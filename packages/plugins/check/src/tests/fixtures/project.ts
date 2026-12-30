import type { TestContext } from 'node:test'

import { mkdir }            from 'node:fs/promises'
import { mkdtemp }          from 'node:fs/promises'
import { realpath }         from 'node:fs/promises'
import { rm }               from 'node:fs/promises'
import { writeFile }        from 'node:fs/promises'
import { tmpdir }           from 'node:os'
import { dirname }          from 'node:path'
import { join }             from 'node:path'

import { Configuration }    from '@yarnpkg/core'
import { Project }          from '@yarnpkg/core'

import { toPortableCwd }    from '@atls/raijin/commands'

export const workspaces = {
  'package.json': '{"private":true,"workspaces":["packages/*"]}',
  'packages/app/package.json': '{"name":"app"}',
  'packages/app/source.ts': 'export const app = true\n',
  'packages/lib/package.json': '{"name":"lib"}',
  'packages/lib/source.ts': 'export const lib = true\n',
}

export const createProject = async (
  context: TestContext,
  files: Readonly<Record<string, string>>
): Promise<{ cwd: string; project: Project }> => {
  const cwd = await realpath(await mkdtemp(join(tmpdir(), 'raijin-check-projects-')))

  context.after(async () => rm(cwd, { recursive: true, force: true }))

  await Promise.all(
    Object.entries(files).map(async ([path, content]) => {
      const file = join(cwd, path)

      await mkdir(dirname(file), { recursive: true })
      await writeFile(file, content)
    })
  )

  const projectCwd = toPortableCwd(cwd)
  const { project } = await Project.find(Configuration.create(projectCwd, projectCwd), projectCwd)

  return { cwd, project }
}
