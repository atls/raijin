import type { WorkspaceCommandContext } from '@atls/raijin/commands'

import { BaseCommand }                  from '@yarnpkg/cli'
import { Option }                       from 'clipanion'

const createAstroCommand = (command: string, description: string) =>
  class AstroCommand extends BaseCommand {
    static override paths = [['renderer', 'astro', command]]

    static override usage = BaseCommand.Usage({ description })

    args = Option.Proxy()

    declare context: WorkspaceCommandContext

    override async execute(): Promise<number> {
      if (this.args.length === 1 && ['-h', '--help'].includes(this.args[0])) {
        this.context.stdout.write(this.cli.usage(this, { detailed: true }))

        return 0
      }

      const { workspace, yarn } = this.context.invocation

      return yarn.execute(['run', '--binaries-only', 'astro', command, ...this.args], {
        locator: workspace.anchoredLocator,
      })
    }
  }

export const astroCommands = [
  createAstroCommand('dev', 'run the Astro development server'),
  createAstroCommand('build', 'build an Astro application'),
  createAstroCommand('preview', 'preview an Astro build locally'),
  createAstroCommand('check', 'check the Astro project for diagnostics'),
  createAstroCommand('sync', 'generate Astro project types'),
]
