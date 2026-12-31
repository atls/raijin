import type { TestContext }                       from 'node:test'

import { readFile }                               from 'node:fs/promises'
import { mkdtemp }                                from 'node:fs/promises'
import { rm }                                     from 'node:fs/promises'
import { tmpdir }                                 from 'node:os'
import { join }                                   from 'node:path'
import { resolve }                                from 'node:path'
import { fileURLToPath }                          from 'node:url'

import { runYarnCommand as runNativeYarnCommand } from '../../../../yarn/command.js'
import { createRelease }                          from '../mocks/release.js'

const moduleDirectory = fileURLToPath(new URL('.', import.meta.url))
const repoRoot = resolve(moduleDirectory, '../../../../../../..')

export const packInstallation = async (context: TestContext) => {
  const fixtureRoot = await mkdtemp(join(tmpdir(), 'raijin-installed-initializer-'))
  context.after(async () => rm(fixtureRoot, { recursive: true, force: true }))
  const archive = join(fixtureRoot, 'raijin.tgz')
  const runtime = await readFile(join(repoRoot, '.yarn/releases/yarn.js'))
  const rootPackageJson = JSON.parse(await readFile(join(repoRoot, 'package.json'), 'utf-8')) as {
    packageManager: string
  }
  const packageJson = JSON.parse(
    await readFile(join(repoRoot, 'packages/raijin/package.json'), 'utf-8')
  ) as {
    version: string
  }
  const expectedYarnVersion = rootPackageJson.packageManager.replace(/^yarn@/u, '')
  const { version } = packageJson
  await runNativeYarnCommand(['workspace', '@atls/raijin', 'pack', '--out', archive], repoRoot, {
    packageManager: rootPackageJson.packageManager,
    followYarnPath: true,
  })

  return {
    fixtureRoot,
    archive,
    expectedYarnVersion,
    ...createRelease(version, rootPackageJson.packageManager, runtime, archive),
  }
}
