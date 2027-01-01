import assert                      from 'node:assert/strict'
import { access }                  from 'node:fs/promises'
import { rm }                      from 'node:fs/promises'
import { join }                    from 'node:path'
import { test }                    from 'node:test'

import { packInstalledConsumer }   from './containers/installed.js'
import { astroConfigFile }         from './fixtures/astro.js'
import { gitignore }               from './fixtures/astro.js'
import { invalidLibrarySource }    from './fixtures/astro.js'
import { librarySource }           from './fixtures/astro.js'
import { sharedRootConfig }        from './fixtures/astro.js'
import { siteComponent }           from './fixtures/astro.js'
import { sitePage }                from './fixtures/astro.js'
import { assertAstroApplications } from './specifications/astro.js'

test('checks installed Astro applications alongside ordinary TypeScript packages', async (context) => {
  const install = await packInstalledConsumer(context)
  const projectOptions = { timeout: 180_000 }

  for await (const linker of ['pnp', 'node-modules'] as const) {
    await context.test(linker, projectOptions, async (linkerContext) => {
      const { cwd, run, read, write, commitBaseline } = await install(
        `shared-root-config-${linker}`,
        {
          linker,
          workspaces: ['packages/*'],
          files: sharedRootConfig,
        }
      )
      await run('install', '--immutable')
      await run('format')

      const config = await read(astroConfigFile)
      const canonicalPage = await read(sitePage)
      const canonicalLibrary = await read(librarySource)

      await linkerContext.test(
        'uses native application scope for root, workspace, and file selections',
        async () => {
          const root = await run('check', '--verify')

          assertAstroApplications(root.stdout, ['packages/site'])
          assert.match(root.stdout, /Result \(\d+ files\):[\s\S]*- 0 errors/u)
          await access(join(cwd, 'packages/site/.astro/types.d.ts'))

          const selected = await run('workspace', 'site', 'check', '--verify')
          const explicit = await run('check', '--verify', sitePage, siteComponent)

          assertAstroApplications(selected.stdout, ['packages/site'])
          assertAstroApplications(explicit.stdout, ['packages/site'])
          assert.equal(await read(astroConfigFile), config)
        }
      )

      await linkerContext.test('detects unaligned Astro imports without rewriting them', async (
        t
      ) => {
        t.after(async () => write(sitePage, canonicalPage))
        const aligned = canonicalPage.split('\n').filter((line) => line.startsWith('import '))
        assert.equal(aligned.length, 2)
        assert.equal(aligned[0].indexOf(' from '), aligned[1].indexOf(' from '))

        const drift = canonicalPage.replace(/ {2,}from /u, ' from ')
        assert.notEqual(drift, canonicalPage)
        await write(sitePage, drift)
        await assert.rejects(run('check', '--verify', sitePage), {
          code: 1,
          stderr: /Format drift/u,
        })
        assert.equal(await read(sitePage), drift)
        await run('format', sitePage)
        assert.equal(await read(sitePage), canonicalPage)
      })

      await linkerContext.test('reports ordinary TypeScript sibling diagnostics', async (t) => {
        t.after(async () => write(librarySource, canonicalLibrary))
        await write(librarySource, invalidLibrarySource)
        await run('format', librarySource)

        await assert.rejects(run('check', '--verify'), { code: 1, stdout: /TS2322/u })
      })

      if (linker !== 'node-modules') return

      await linkerContext.test('reports invalid Astro component props', async (t) => {
        t.after(async () => write(sitePage, canonicalPage))
        await write(sitePage, canonicalPage.replace(/label=(['"])Hi\1/u, 'label={42}'))

        await assert.rejects(run('check', '--verify', sitePage), { code: 1, stdout: /2322/u })
      })

      await linkerContext.test('reports unresolved Astro expressions', async (t) => {
        t.after(async () => write(sitePage, canonicalPage))
        await write(sitePage, '<p>{missingName}</p>\n')

        await assert.rejects(run('check', '--verify', sitePage), {
          code: 1,
          stdout: /missingName/u,
        })
      })

      await linkerContext.test('reports Astro format drift without rewriting the file', async (
        t
      ) => {
        t.after(async () => write(sitePage, canonicalPage))
        const drift = '<div    id="drift">Example</div>\n'
        await write(sitePage, drift)

        await assert.rejects(run('check', '--verify', sitePage), {
          code: 1,
          stderr: /Format drift/u,
        })
        assert.equal(await read(sitePage), drift)
      })

      await linkerContext.test('applies Astro lint rules to authored templates', async (t) => {
        t.after(async () => write(sitePage, canonicalPage))
        await write(sitePage, "<div set:html={'ok'} set:text={'conflict'} />\n")

        await assert.rejects(run('lint', sitePage), {
          code: 1,
          stdout: /astro\/no-conflict-set-directives/u,
        })
      })

      await linkerContext.test('excludes generated Astro files from format, lint and tests', async (
        t
      ) => {
        const generated = 'packages/site/.astro/hidden.test.js'
        const broken = 'throw new Error("generated test must not run");\n'

        t.after(async () => rm(join(cwd, generated), { force: true }))
        await write(generated, broken)
        await run('format', generated)
        await run('lint', generated)
        await run('check', '--verify')
        assert.equal(await read(generated), broken)
      })

      await linkerContext.test(
        'checks dependent Astro apps when a TypeScript workspace changes',
        async (t) => {
          t.after(async () => {
            await Promise.all([
              write('.gitignore', gitignore),
              write(librarySource, canonicalLibrary),
              rm(join(cwd, '.git'), { recursive: true, force: true }),
            ])
          })

          await write('.gitignore', `${gitignore}.astro/\n`)
          await commitBaseline()
          await write(librarySource, 'export const value: number = 2\n')

          const affected = await run('check', '--verify', '--since', 'HEAD')

          assertAstroApplications(affected.stdout, ['packages/site'])
        }
      )

      await linkerContext.test('diagnoses an Astro file outside any Astro application', async (
        t
      ) => {
        const orphan = 'packages/lib/orphan.astro'

        t.after(async () => rm(join(cwd, orphan), { force: true }))
        await write(orphan, '<p>Detached template</p>\n')

        await assert.rejects(run('check', '--verify', orphan), {
          code: 1,
          stdout: /Cannot determine an Astro application/u,
        })
      })
    })
  }
})
