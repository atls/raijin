import type { WorkspaceCommandContext } from '@atls/raijin/commands'
import type {}                          from '@yarnpkg/plugin-pnp'

import { BaseCommand }                  from '@yarnpkg/cli'
import { Option }                       from 'clipanion'

import { createCommandInput }           from '@atls/raijin/commands'
import { toNativeCwd }                  from '@atls/raijin/commands'
import { toNativePath }                 from '@atls/raijin/filesystem'

import { writeLintException }           from './presenters/exception.js'
import { writeLintResult }              from './presenters/result.js'
import { lintProjectSources }           from './project.js'

export class LintCommand extends BaseCommand {
  static override paths = [['lint']]

  static override usage = BaseCommand.Usage({
    description: 'lint project files',
  })

  declare context: WorkspaceCommandContext

  fix = Option.Boolean('--fix')

  files: Array<string> = Option.Rest()

  cache: boolean = Option.Boolean('--cache', false)

  override async execute(): Promise<number> {
    try {
      const { executionCwd, invocationCwd, project } = this.context.invocation
      const input = createCommandInput({
        cwd: invocationCwd,
        source: 'explicit',
        targets: this.files,
      })
      const { configuration } = this.context.invocation.workspace.project
      const result = await lintProjectSources({
        rootCwd: toNativeCwd(project.cwd),
        cwd: toNativeCwd(executionCwd),
        pnpIgnorePatterns:
          executionCwd === project.cwd && configuration.get('nodeLinker') === 'pnp'
            ? configuration.get('pnpIgnorePatterns')
            : [],
        targets:
          input.targets.length > 0
            ? input.targets.map(({ path }) => toNativePath(path))
            : undefined,
        fix: this.fix,
        cache: this.cache,
      })

      writeLintResult(this.context, result)

      return result.terminal.exitCode
    } catch (error) {
      writeLintException(this.context, error)

      return 1
    }
  }
}
