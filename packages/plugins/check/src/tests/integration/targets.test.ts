import assert                      from 'node:assert/strict'
import { test }                    from 'node:test'

import { packInstalledConsumer }   from './containers/installed.js'
import { docsPage }                from './fixtures/astro.js'
import { independentProjects }     from './fixtures/astro.js'
import { librarySource }           from './fixtures/astro.js'
import { libraryUnitTest }         from './fixtures/astro.js'
import { siteComponent }           from './fixtures/astro.js'
import { sitePage }                from './fixtures/astro.js'
import { validLibrarySource }      from './fixtures/astro.js'
import { alphaSource }             from './fixtures/typescript.js'
import { betaSource }              from './fixtures/typescript.js'
import { outsideConfig }           from './fixtures/typescript.js'
import { sharedProject }           from './fixtures/typescript.js'
import { assertAstroApplications } from './specifications/astro.js'
import { failedOutput }            from './specifications/failure.js'

const assignmentDiagnostics = (output: string) =>
  Array.from(
    output.matchAll(/([\w-]+\.ts):\d+:\d+[^\r\n]*\bTS2322\b/gu),
    ([, filename]) => filename
  ).sort()

test('checks selected targets in installed projects', async (context) => {
  const install = await packInstalledConsumer(context)

  await context.test('TypeScript workspaces sharing a config', { timeout: 120_000 }, async (t) => {
    const { run } = await install('shared-typescript-config', {
      linker: 'pnp',
      workspaces: ['packages/*'],
      files: sharedProject,
    })

    await run('format')

    await t.test(
      'combines disjoint file roots without repeating their imported diagnostics',
      async () => {
        const { stdout } = await failedOutput(run('check', '--verify', alphaSource, betaSource))

        assert.deepEqual(
          assignmentDiagnostics(stdout),
          ['alpha.ts', 'beta.ts', 'common.ts'],
          stdout
        )
      }
    )

    for await (const targets of [
      ['packages/alpha', outsideConfig],
      [outsideConfig, 'packages/alpha'],
    ]) {
      await t.test(
        `checks ${targets.join(' ')} including the file outside the TS config`,
        async () => {
          const { stdout, stderr } = await failedOutput(run('check', '--verify', ...targets))

          assert.doesNotMatch(stdout + stderr, /Parsing error|Format drift/u)
          assert.deepEqual(
            assignmentDiagnostics(stdout),
            ['alpha.ts', 'beta.ts', 'common.ts', 'outside-config.ts', 'unselected.ts'],
            stdout
          )
        }
      )
    }
  })

  await context.test('independent Astro and TypeScript projects', { timeout: 180_000 }, async (
    t
  ) => {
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

        assertAstroApplications(stdout, ['packages/site'])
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

        assertAstroApplications(stdout, ['apps/docs', 'packages/site'])
        assert.match(stdout, /missingTitle/u)
        assert.doesNotMatch(stdout, /\bTS2322\b/u)
      }
    )

    await t.test('verifies overlapping targets when all selected projects are valid', async (
      check
    ) => {
      const originalSource = await read(librarySource)
      check.after(async () => write(librarySource, originalSource))
      await write(librarySource, validLibrarySource)

      const { stdout } = await run('check', '--verify', 'packages', 'packages/lib')

      assertAstroApplications(stdout, ['packages/site'])
      assert.equal(stdout.split(libraryUnitTest).length - 1, 1, stdout)
    })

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
})
