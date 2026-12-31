import type { CommandInput }            from '@atls/raijin/commands'
import type { WorkspaceCommandContext } from '@atls/raijin/commands'

import type { LintProjectInput }        from './interfaces/input.js'

import { toNativePath }                 from '@atls/raijin/filesystem'

import { writeLintResult }              from './presenters/result.js'
import { lintProjectSources }           from './project.js'

type LintScope = Pick<LintProjectInput, 'cwd' | 'exclude' | 'pnpIgnorePatterns'> & {
  readonly targets?: CommandInput
}

export const createLintStage = (
  {
    projectCwd,
    scopes,
  }: { readonly projectCwd: string; readonly scopes: ReadonlyArray<LintScope> },
  output: Pick<WorkspaceCommandContext, 'stderr' | 'stdout'>
) => ({
  name: 'Lint',
  tasks: scopes.map(({ cwd, targets, pnpIgnorePatterns, exclude }) =>
    async () => {
      const result = await lintProjectSources({
        rootCwd: projectCwd,
        cwd,
        pnpIgnorePatterns,
        exclude,
        targets: targets ? targets.targets.map(({ path }) => toNativePath(path)) : [cwd],
      })

      writeLintResult(output, result)
      return result.terminal.exitCode
    }),
})
