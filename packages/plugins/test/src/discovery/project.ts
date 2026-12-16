import type { Input }                           from './input.js'

import { toNativeCwd }                          from '@atls/raijin/commands'

import { createProjectFilter }                  from './exclusions/project.js'
import { collectTests as collectScenarioTests } from './scenario/collect.js'
import { resolveFolderPattern }                 from './scenario/selection.js'
import { collectTests as collectTargetTests }   from './target/collect.js'

export const discoverProjectTests = async ({
  cwd,
  input,
  rootCwd,
  scenario,
  workspaceCwds = [],
}: Input): Promise<Array<string>> => {
  const { includeFile, shouldTraverse } = await createProjectFilter(cwd, rootCwd, workspaceCwds)
  const nativeCwd = toNativeCwd(input.cwd)
  const folderPattern = resolveFolderPattern(scenario)
  const files =
    input.targets.length < 1
      ? await collectScenarioTests(input.cwd, folderPattern, shouldTraverse)
      : Array.from(
          new Set(
            (
              await Promise.all(
                input.targets.map(async (target) =>
                  collectTargetTests(
                    nativeCwd,
                    folderPattern,
                    rootCwd,
                    scenario,
                    target,
                    shouldTraverse
                  ))
              )
            ).flat()
          )
        )

  const included = await Promise.all(files.map(includeFile))
  return files.filter((_, index) => included[index])
}
