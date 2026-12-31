import type { TestContext } from 'node:test'

import { mkdir }            from 'node:fs/promises'
import { mkdtemp }          from 'node:fs/promises'
import { rm }               from 'node:fs/promises'
import { writeFile }        from 'node:fs/promises'
import { tmpdir }           from 'node:os'
import { join }             from 'node:path'

export const createExclusionProject = async (test: TestContext, source: string) => {
  const cwd = await mkdtemp(join(tmpdir(), 'raijin-lint-exclusion-'))
  test.after(async () => rm(cwd, { recursive: true, force: true }))

  const excludedDirectory = join(cwd, 'packages/group/lib')
  const siblingDirectory = join(cwd, 'packages/lib-shared')
  const excludedFile = join(excludedDirectory, 'index.ts')
  const siblingFile = join(siblingDirectory, 'index.ts')

  await mkdir(excludedDirectory, { recursive: true })
  await mkdir(siblingDirectory, { recursive: true })
  await writeFile(join(cwd, 'package.json'), '{"type":"module"}\n')
  await writeFile(
    join(cwd, 'eslint.config.mjs'),
    "export default [{ files: ['**/*.ts'], rules: { semi: ['error', 'always'], 'no-console': 'error' } }]\n"
  )
  await writeFile(excludedFile, source)
  await writeFile(siblingFile, source)

  return { cwd, excludedDirectory, excludedFile, siblingFile }
}
