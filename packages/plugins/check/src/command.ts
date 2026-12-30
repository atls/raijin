import type { WorkspaceCommandContext } from '@atls/raijin/commands'

import { BaseCommand }                  from '@yarnpkg/cli'
import { Option }                       from 'clipanion'
import { UsageError }                   from 'clipanion'

import { createCommandInput }           from '@atls/raijin/commands'

import { runCheck }                     from './run.js'

export class CheckCommand extends BaseCommand {
  static override paths = [['check']]

  static override usage = BaseCommand.Usage({
    description: 'run Format, Lint, TypeCheck, unit and integration verification',
    examples: [
      ['Repair the full project', 'yarn check'],
      ['Verify changed workspaces', 'yarn check --verify --since origin/main'],
      ['Check a package', 'yarn check packages/app'],
      ['Check one source file', 'yarn check packages/app/src/index.ts'],
    ],
  })

  declare context: WorkspaceCommandContext

  verify = Option.Boolean('--verify', false)

  since = Option.String('--since')

  targets: Array<string> = Option.Rest()

  override async execute(): Promise<number> {
    if (this.since && !this.verify) {
      throw new UsageError('--since requires --verify')
    }

    if (this.since && this.targets.length > 0) {
      throw new UsageError('--since cannot be combined with explicit targets')
    }

    const { invocation } = this.context

    if (this.since) {
      return runCheck(this.context, { kind: 'since', ref: this.since }, this.verify)
    }

    if (this.targets.length > 0) {
      const input = createCommandInput({
        cwd: invocation.invocationCwd,
        source: 'explicit',
        targets: this.targets,
      })

      return runCheck(this.context, { kind: 'targets', input }, this.verify)
    }

    return runCheck(this.context, { kind: 'default', workspace: invocation.workspace }, this.verify)
  }
}
