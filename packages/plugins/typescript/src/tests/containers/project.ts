import type { TestContext } from 'node:test'

import { mkdir }            from 'node:fs/promises'
import { mkdtemp }          from 'node:fs/promises'
import { readdir }          from 'node:fs/promises'
import { rm }               from 'node:fs/promises'
import { writeFile }        from 'node:fs/promises'
import { tmpdir }           from 'node:os'
import { dirname }          from 'node:path'
import { join }             from 'node:path'

export const createProject = async (context: TestContext, files: Record<string, string>) => {
  const cwd = await mkdtemp(join(tmpdir(), 'raijin-typecheck-project-'))

  context.after(async () => rm(cwd, { recursive: true, force: true }))

  await writeFile(join(cwd, 'package.json'), '{"type":"module"}\n')
  await Promise.all(
    Object.entries(files).map(async ([path, source]) => {
      const file = join(cwd, path)

      await mkdir(dirname(file), { recursive: true })
      await writeFile(file, source)
    })
  )

  return {
    cwd,
    snapshot: async (): Promise<Array<string>> => (await readdir(cwd, { recursive: true })).sort(),
  }
}
