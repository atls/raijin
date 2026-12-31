import type { TestContext } from 'node:test'

import { mkdir }            from 'node:fs/promises'
import { mkdtemp }          from 'node:fs/promises'
import { rm }               from 'node:fs/promises'
import { writeFile }        from 'node:fs/promises'
import { tmpdir }           from 'node:os'
import { join }             from 'node:path'

export const createExclusionProject = async (test: TestContext, source: string) => {
  const cwd = await mkdtemp(join(tmpdir(), 'raijin-format-exclusion-'))
  test.after(async () => rm(cwd, { recursive: true, force: true }))

  const excludedDirectory = join(cwd, 'packages/lib')
  const siblingDirectory = join(cwd, 'packages/lib-shared')
  const excludedFile = join(excludedDirectory, 'index.ts')
  const siblingFile = join(siblingDirectory, 'index.ts')

  await mkdir(excludedDirectory, { recursive: true })
  await mkdir(siblingDirectory, { recursive: true })
  await writeFile(join(cwd, 'package.json'), '{}\n')
  await writeFile(excludedFile, source)
  await writeFile(siblingFile, source)

  return { cwd, excludedDirectory, excludedFile, siblingFile }
}
