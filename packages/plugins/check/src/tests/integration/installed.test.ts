import assert                    from 'node:assert/strict'
import { mkdir }                 from 'node:fs/promises'
import { join }                  from 'node:path'
import { test }                  from 'node:test'

import { packInstalledConsumer } from './containers/installed.js'
import { appDirectory }          from './fixtures/focused.js'
import { appSource }             from './fixtures/focused.js'
import { focusedWorkspace }      from './fixtures/focused.js'
import { fontWorkspace }         from './fixtures/fonts.js'
import { failedOutput }          from './specifications/failure.js'

const stageHeaders = (stdout: string) => stdout.match(/^(?:Format|Lint|TypeCheck|Test:.*)$/gmu)

test(
  'verifies an installed PnP consumer through native check and test commands',
  {
    timeout: 120_000,
  },
  async (t) => {
    const install = await packInstalledConsumer(t)
    const { cwd, run, runAt, write, read } = await install('focused-check', {
      linker: 'pnp',
      workspaces: ['packages/*'],
      files: { ...focusedWorkspace, ...fontWorkspace },
    })

    await t.test(
      'focused check uses the invoking workspace formatter, linter and TypeScript config',
      async () => {
        await failedOutput(runAt(appDirectory, 'check', 'source.ts'))
        const formattedSource = await read(appSource)

        assert.match(formattedSource, /console\.log\('hello'\)/u)
        const { stdout, stderr } = await failedOutput(
          runAt(appDirectory, 'check', '--verify', 'source.ts')
        )
        const output = stdout + stderr

        assert.deepEqual(stageHeaders(stdout), ['Format', 'Lint', 'TypeCheck'])
        assert.match(output, /unused|never read/u)
        assert.doesNotMatch(output, /Format drift|no-console/u)
        assert.equal(await read(appSource), formattedSource)
      }
    )

    await t.test(
      'package check uses the workspace project and discovers both test scenarios',
      async () => {
        await run('format', appDirectory)
        const formattedSource = await read(appSource)
        const { stdout, stderr } = await failedOutput(run('check', '--verify', appDirectory))
        const output = stdout + stderr

        assert.deepEqual(stageHeaders(stdout), [
          'Format',
          'Lint',
          'TypeCheck',
          'Test:unit',
          'Test:integration',
        ])
        assert.match(output, /TS6133/u)
        assert.doesNotMatch(output, /TS6053|Format drift|no-console/u)
        assert.equal(await read(appSource), formattedSource)
      }
    )

    await t.test(
      'test discovery skips another Git checkout and resolves paths from the project root',
      async () => {
        await mkdir(join(cwd, 'copies/other/.git'), { recursive: true })
        await mkdir(join(cwd, appDirectory, '.git'))
        await write(
          'copies/other/integration/source.test.js',
          "throw new Error('foreign checkout')\n"
        )
        await write(
          'integration/root.test.js',
          "import test from 'node:test'\ntest('root case', () => {})\n"
        )

        const byName = await run('test', 'integration', 'source')
        const fromRoot = await runAt(
          appDirectory,
          'test',
          'integration',
          'integration/root*.test.js'
        )

        assert.match(byName.stdout, /integration/u)
        assert.match(fromRoot.stdout, /root case/u)
      }
    )

    await t.test(
      'loads TrueType assets through the installed test and check commands',
      async () => {
        const runFonts = async (...args: Array<string>) => runAt('packages/fonts', ...args)

        await runFonts('format', '.')
        assert.match((await runFonts('test', 'unit')).stdout, /unit font URL/u)
        assert.match((await runFonts('test', 'integration')).stdout, /integration font URL/u)

        const checked = await runFonts('check', '--verify', '.')

        assert.match(checked.stdout, /unit font URL/u)
        assert.match(checked.stdout, /integration font URL/u)
      }
    )
  }
)
