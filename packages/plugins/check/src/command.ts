import type { WorkspaceCommandContext }  from '@atls/raijin/commands'
import type {}                           from '@yarnpkg/plugin-pnp'

import type { TypecheckScope }           from './typecheck/projects.js'

import { BaseCommand }                   from '@yarnpkg/cli'
import { Option }                        from 'clipanion'
import { UsageError }                    from 'clipanion'

import { createCommandInput }            from '@atls/raijin/commands'
import { toNativeCwd }                   from '@atls/raijin/commands'
import { toPortablePath }                from '@atls/raijin/filesystem'
import { getWorkspacePackageNames }      from '@atls/raijin/project'
import { resolveTypecheckProjectConfig } from '@atls/yarn-plugin-typescript'

import { runCheckPolicy }                from './policy.js'
import { selectTargetGroups }            from './targets/selection.js'
import { isAstroWorkspace }              from './typecheck/astro.js'
import { astroScope }                    from './typecheck/projects.js'
import { excludeAstroSources }           from './typecheck/projects.js'
import { getTypecheckManifestSources }   from './typecheck/projects.js'
import { resolveProjectTypecheckScopes } from './typecheck/projects.js'
import { resolveTargetTypecheckScopes }  from './typecheck/projects.js'
import { resolveCheckWorkspaces }        from './workspaces/selection.js'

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
    const { project } = invocation.yarn
    const projectCwd = toNativeCwd(project.cwd)
    const workspaceCwds = project.workspaces.map(({ cwd }) => toNativeCwd(cwd))
    const workspacePackageNames = getWorkspacePackageNames(project)
    const pnpIgnorePatterns =
      project.configuration.get('nodeLinker') === 'pnp'
        ? project.configuration.get('pnpIgnorePatterns')
        : []

    if (this.since) {
      const workspaces = await resolveCheckWorkspaces(project, this.since)

      if (workspaces.length === 0) {
        this.context.stdout.write('No workspaces changed\n')

        return 0
      }

      const checkedConfigs = new Set<string>()
      const exclude = excludeAstroSources(project)
      let failed = false

      for await (const workspace of workspaces) {
        const cwd = toNativeCwd(workspace.cwd)
        const astro = isAstroWorkspace(workspace)
        const config = astro ? undefined : await resolveTypecheckProjectConfig(cwd, projectCwd)
        const skipTypecheck = config !== undefined && checkedConfigs.has(config)
        const configOwner = config
          ? (project.tryWorkspaceByFilePath(toPortablePath(config)) ?? project.topLevelWorkspace)
          : workspace

        if (config) {
          checkedConfigs.add(config)
        }

        const manifestPolicySources = getTypecheckManifestSources(project, configOwner)
        let typecheckScopes: ReadonlyArray<TypecheckScope> = astro
          ? [astroScope(workspace)]
          : [{ kind: 'project', cwd, exclude, manifestPolicySources }]

        if (workspace === project.topLevelWorkspace) {
          typecheckScopes = await resolveProjectTypecheckScopes(project)
        }

        this.context.stdout.write(`Checking ${workspace.relativeCwd}\n`)

        const code = await runCheckPolicy({
          workspaceCwds,
          cwd,
          projectCwd,
          pnpIgnorePatterns: cwd === projectCwd ? pnpIgnorePatterns : [],
          verify: true,
          skipTypecheck,
          typecheckScopes,
          workspacePackageNames,
          manifestPolicySources,
          stdout: this.context.stdout,
          stderr: this.context.stderr,
        })

        failed ||= code !== 0
      }

      return failed ? 1 : 0
    }

    if (this.targets.length > 0) {
      const input = createCommandInput({
        cwd: invocation.invocationCwd,
        source: 'explicit',
        targets: this.targets,
      })
      const groups = await selectTargetGroups(project, input)
      let failed = false

      const checkedAstro = new Set<string>()

      for await (const group of groups) {
        const scopes = (await resolveTargetTypecheckScopes(project, group)).filter((scope) => {
          if (scope.kind !== 'astro') return true
          if (checkedAstro.has(scope.cwd)) return false
          checkedAstro.add(scope.cwd)

          return true
        })
        const code = await runCheckPolicy({
          workspaceCwds,
          cwd: toNativeCwd(group.workspace.cwd),
          projectCwd,
          pnpIgnorePatterns: group.workspace.cwd === project.cwd ? pnpIgnorePatterns : [],
          verify: this.verify,
          targets: group.input,
          testTargets: group.directories.targets.length > 0 ? group.directories : undefined,
          typecheckScopes: scopes,
          workspacePackageNames,
          manifestPolicySources: getTypecheckManifestSources(project, group.workspace),
          stdout: this.context.stdout,
          stderr: this.context.stderr,
        })

        failed ||= code !== 0
      }

      return failed ? 1 : 0
    }

    const astroWorkspace =
      invocation.workspace !== project.topLevelWorkspace && isAstroWorkspace(invocation.workspace)
    const cwd = astroWorkspace ? toNativeCwd(invocation.workspace.cwd) : projectCwd

    return runCheckPolicy({
      workspaceCwds,
      cwd,
      projectCwd,
      pnpIgnorePatterns: astroWorkspace ? [] : pnpIgnorePatterns,
      verify: this.verify,
      typecheckScopes: astroWorkspace
        ? [astroScope(invocation.workspace)]
        : await resolveProjectTypecheckScopes(project),
      workspacePackageNames,
      manifestPolicySources: getTypecheckManifestSources(project, project.topLevelWorkspace),
      stdout: this.context.stdout,
      stderr: this.context.stderr,
    })
  }
}
