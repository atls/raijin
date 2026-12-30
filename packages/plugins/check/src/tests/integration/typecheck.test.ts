import assert                    from 'node:assert/strict'
import { test }                  from 'node:test'

import { packInstalledConsumer } from './containers/installed.js'
import { alphaSource }           from './fixtures/typescript.js'
import { betaSource }            from './fixtures/typescript.js'
import { outsideConfig }         from './fixtures/typescript.js'
import { sharedProject }         from './fixtures/typescript.js'
import { failedOutput }          from './specifications/failure.js'

const assignmentDiagnostics = (output: string) =>
  Array.from(
    output.matchAll(/([\w-]+\.ts):\d+:\d+[^\r\n]*\bTS2322\b/gu),
    ([, filename]) => filename
  ).sort()

test('combines TypeScript selections with the same configuration', { timeout: 120_000 }, async (
  t
) => {
  const install = await packInstalledConsumer(t)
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

      assert.deepEqual(assignmentDiagnostics(stdout), ['alpha.ts', 'beta.ts', 'common.ts'], stdout)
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
