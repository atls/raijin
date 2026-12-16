import { execFile }      from 'node:child_process'
import { join }          from 'node:path'
import { test }          from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify }     from 'node:util'

const execute = promisify(execFile)
const root = fileURLToPath(new URL('../../../../../../', import.meta.url))
const runtime = join(root, '.yarn/releases/yarn.js')

for (const command of ['check/src/command.ts', 'format/src/command.tsx', 'lint/src/command.ts']) {
  test(`typechecks ${command} as the only root file with Yarn PnP settings`, async () => {
    await execute(process.execPath, [runtime, 'typecheck', `packages/plugins/${command}`], {
      cwd: root,
    })
  })
}
