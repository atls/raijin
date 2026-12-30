import assert                    from 'node:assert/strict'
import { access }                from 'node:fs/promises'
import { join }                  from 'node:path'
import { test }                  from 'node:test'

import { packInstalledConsumer } from './containers/installed.js'
import { astroConfigFile }       from './fixtures/astro.js'
import { docsPage }              from './fixtures/astro.js'
import { gitignore }             from './fixtures/astro.js'
import { independentProjects }   from './fixtures/astro.js'
import { librarySource }         from './fixtures/astro.js'
import { libraryUnitTest }       from './fixtures/astro.js'
import { sharedRootConfig }      from './fixtures/astro.js'
import { siteComponent }         from './fixtures/astro.js'
import { sitePage }              from './fixtures/astro.js'
import { failedOutput }          from './specifications/failure.js'

const astroApplications = (output: string) =>
  Array.from(
    output.matchAll(/Astro check \(application scope\): ([^\r\n]+)/gu),
    ([, application]) => application
  ).sort()

test(
  'checks installed Astro applications alongside ordinary TypeScript packages',
  {
    timeout: 240_000,
  },
  async (context) => {
    const install = await packInstalledConsumer(context)

    for await (const linker of ['pnp', 'node-modules'] as const) {
      await context.test(linker, async (linkerContext) => {
        const fixture = await install(`shared-root-config-${linker}`, {
          linker,
          workspaces: ['packages/*'],
          files: sharedRootConfig,
        })
        const { cwd, run, read, write, git } = fixture

        await run('install', '--immutable')
        await run('format')

        const config = await read(astroConfigFile)
        const canonicalPage = await read(sitePage)
        const canonicalLibrary = await read(librarySource)

        await linkerContext.test(
          'uses native application scope for root, workspace, and file selections',
          async () => {
            const root = await run('check', '--verify')

            assert.deepEqual(astroApplications(root.stdout), ['packages/site'])
            assert.match(root.stdout, /Result \(\d+ files\):[\s\S]*- 0 errors/u)
            await access(join(cwd, 'packages/site/.astro/types.d.ts'))

            const selected = await run('workspace', 'site', 'check', '--verify')
            const explicit = await run('check', '--verify', sitePage, siteComponent)

            assert.deepEqual(astroApplications(selected.stdout), ['packages/site'])
            assert.deepEqual(astroApplications(explicit.stdout), ['packages/site'])
            assert.equal(await read(astroConfigFile), config)
          }
        )

        await linkerContext.test('reports ordinary TypeScript sibling diagnostics', async (t) => {
          t.after(async () => write(librarySource, canonicalLibrary))
          await write(librarySource, 'export const value: number = "broken"\n')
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

        await linkerContext.test(
          'excludes generated Astro files from format, lint and tests',
          async () => {
            const generated = 'packages/site/.astro/hidden.test.js'
            const broken = 'throw new Error("generated test must not run");\n'
            await write(generated, broken)
            await run('format', generated)
            await run('lint', generated)
            await run('check', '--verify')
            assert.equal(await read(generated), broken)
          }
        )

        await linkerContext.test(
          'checks dependent Astro apps when a TypeScript workspace changes',
          async () => {
            await write('.gitignore', `${gitignore}.astro/\n`)
            await git('init', '--quiet')
            await git('add', '.')
            await git(
              '-c',
              'user.name=Fixture',
              '-c',
              'user.email=fixture@example.test',
              '-c',
              'commit.gpgsign=false',
              'commit',
              '--quiet',
              '-m',
              'baseline'
            )
            await write(librarySource, 'export const value: number = 2\n')

            const affected = await run('check', '--verify', '--since', 'HEAD')

            assert.deepEqual(astroApplications(affected.stdout), ['packages/site'])
          }
        )

        await linkerContext.test(
          'diagnoses an Astro file outside any Astro application',
          async () => {
            const orphan = 'packages/lib/orphan.astro'
            await write(orphan, '<p>Detached template</p>\n')

            await assert.rejects(run('check', '--verify', orphan), {
              code: 1,
              stdout: /Cannot determine an Astro application/u,
            })
          }
        )
      })
    }
    await context.test('independent Astro and TypeScript projects', async (t) => {
      const { run, read, write } = await install('independent-projects', {
        linker: 'node-modules',
        workspaces: ['packages/*', 'apps/*'],
        files: independentProjects,
      })

      await run('format')

      for await (const targets of [
        ['packages'],
        ['packages', 'packages/lib'],
        ['packages/lib', 'packages'],
      ]) {
        await t.test(`checks ${targets.join(' ')} once per project`, async () => {
          const { stdout, stderr } = await failedOutput(run('check', '--verify', ...targets))

          assert.deepEqual(astroApplications(stdout), ['packages/site'], stdout)
          assert.doesNotMatch(stdout + stderr, /(?:^|\n)Format:|\b\d+ problems?\b|Format drift/u)
          assert.equal([...stdout.matchAll(/\bTS2322\b/gu)].length, 1, stdout)
          assert.match(stdout, /\bsource\.ts\b/u)
          assert.equal(stdout.split(libraryUnitTest).length - 1, 1, stdout)
        })
      }

      await t.test(
        'checks both independent Astro apps when files from both are selected',
        async () => {
          const { stdout } = await failedOutput(
            run('check', '--verify', sitePage, docsPage, siteComponent)
          )

          assert.deepEqual(astroApplications(stdout), ['apps/docs', 'packages/site'], stdout)
          assert.match(stdout, /missingTitle/u)
          assert.doesNotMatch(stdout, /\bTS2322\b/u)
        }
      )

      await t.test(
        'verifies overlapping targets when all selected projects are valid',
        async () => {
          await write(librarySource, sharedRootConfig[librarySource])

          const { stdout } = await run('check', '--verify', 'packages', 'packages/lib')

          assert.deepEqual(astroApplications(stdout), ['packages/site'])
          assert.equal(stdout.split(libraryUnitTest).length - 1, 1, stdout)
        }
      )

      await t.test('reports format drift and lint diagnostics once for overlapping targets', async (
        check
      ) => {
        const canonical = await read(librarySource)
        const drift = 'export const value:number=1\nconsole.log(value)\n'

        check.after(async () => write(librarySource, canonical))
        await write(librarySource, drift)

        const { stdout, stderr } = await failedOutput(
          run('check', '--verify', 'packages', 'packages/lib')
        )
        const output = stdout + stderr

        assert.equal([...output.matchAll(/Format drift:/gu)].length, 1, output)
        assert.equal([...output.matchAll(/\bno-console\b/gu)].length, 1, output)
        assert.equal(await read(librarySource), drift)
      })
    })
  }
)
