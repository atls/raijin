import type { CommandInput }             from '@atls/raijin/commands'
import type {}                           from '@yarnpkg/plugin-pnp'
import type { TypecheckScope }           from '@atls/yarn-plugin-typescript'
import type { Project }                  from '@yarnpkg/core'
import type { Workspace }                from '@yarnpkg/core'

import { ppath }                         from '@yarnpkg/fslib'

import { createCommandInput }            from '@atls/raijin/commands'
import { toNativeCwd }                   from '@atls/raijin/commands'
import { toPortablePath }                from '@atls/raijin/filesystem'
import { getWorkspacePackageNames }      from '@atls/raijin/project'
import { isAstroWorkspace }              from '@atls/yarn-plugin-typescript'

import { selectTargetGroups }            from './targets/selection.js'
import { resolveProjectTypecheckScopes } from './typecheck/projects.js'
import { resolveTargetTypecheckScopes }  from './typecheck/projects.js'
import { resolveCheckWorkspaces }        from './workspaces/selection.js'

export type CheckSelection =

    | { readonly kind: 'default'; readonly workspace: Workspace }
    | { readonly kind: 'since'; readonly ref: string }
    | { readonly kind: 'targets'; readonly input: CommandInput }

export type CheckScope = {
  readonly cwd: string
  readonly pnpIgnorePatterns: ReadonlyArray<string>
  readonly exclude?: (path: string) => boolean
  readonly targets?: CommandInput
  readonly testTargets?: CommandInput
}

export type TestCheckScope = {
  readonly cwd: string
  readonly input: CommandInput
}

export type CheckPlan = {
  readonly projectCwd: string
  readonly workspaceCwds: ReadonlyArray<string>
  readonly workspacePackageNames: ReadonlyArray<string>
  readonly scopes: ReadonlyArray<CheckScope>
  readonly testScopes: ReadonlyArray<TestCheckScope>
  readonly typecheckScopes: ReadonlyArray<TypecheckScope>
  readonly checking: ReadonlyArray<string>
}

const assignScopeCoverage = (scopes: ReadonlyArray<CheckScope>): ReadonlyArray<CheckScope> =>
  scopes.map((scope) => {
    const cwd = toPortablePath(scope.cwd)
    const coveredByDescendants = scopes.flatMap((other) => {
      const otherCwd = toPortablePath(other.cwd)

      if (cwd === otherCwd || ppath.contains(cwd, otherCwd) === null) return []

      return other.targets?.targets.map(({ path }) => path) ?? [otherCwd]
    })

    if (coveredByDescendants.length === 0) return scope

    return {
      ...scope,
      exclude: (path) => {
        const candidate = toPortablePath(path)

        return coveredByDescendants.some((target) => ppath.contains(target, candidate) !== null)
      },
    }
  })

export const createCheckPlan = async (
  project: Project,
  selection: CheckSelection
): Promise<CheckPlan> => {
  const projectCwd = toNativeCwd(project.cwd)
  const workspaceCwds = project.workspaces.map(({ cwd }) => toNativeCwd(cwd))
  const workspacePackageNames = getWorkspacePackageNames(project)
  const pnpIgnorePatterns =
    project.configuration.get('nodeLinker') === 'pnp'
      ? project.configuration.get('pnpIgnorePatterns')
      : []
  const common = { projectCwd, workspaceCwds, workspacePackageNames }
  const finish = (
    scopes: ReadonlyArray<CheckScope>,
    typecheckScopes: ReadonlyArray<TypecheckScope>,
    checking: ReadonlyArray<string> = []
  ): CheckPlan => ({
    ...common,
    scopes: assignScopeCoverage(scopes),
    typecheckScopes,
    checking,
    testScopes: scopes
      .filter(({ targets, testTargets }) => !targets || testTargets)
      .map(({ cwd, testTargets }) => ({
        cwd,
        input: testTargets ?? createCommandInput({ cwd: toPortablePath(cwd), source: 'generated' }),
      }))
      .sort((left, right) => right.cwd.length - left.cwd.length),
  })
  const scopeFor = (workspace: Workspace): CheckScope => ({
    cwd: toNativeCwd(workspace.cwd),
    pnpIgnorePatterns: workspace.cwd === project.cwd ? pnpIgnorePatterns : [],
  })

  if (selection.kind === 'targets') {
    const groups = await selectTargetGroups(project, selection.input)
    const scopes = groups.map(({ workspace, input, directories, files }): CheckScope => {
      const outermost = directories.targets.filter(
        ({ path }) =>
          !directories.targets.some(
            (other) => path !== other.path && ppath.contains(other.path, path) !== null
          )
      )

      const retained = new Set([...outermost, ...files.targets])

      return {
        ...scopeFor(workspace),
        targets: { ...input, targets: input.targets.filter((target) => retained.has(target)) },
        testTargets: outermost.length > 0 ? { ...directories, targets: outermost } : undefined,
      }
    })

    return finish(scopes, await resolveTargetTypecheckScopes(project, ...groups))
  }

  if (selection.kind === 'since') {
    const workspaces = await resolveCheckWorkspaces(project, selection.ref)
    const typecheckScopes = workspaces.includes(project.topLevelWorkspace)
      ? await resolveProjectTypecheckScopes(project)
      : await resolveProjectTypecheckScopes(project, workspaces)

    return finish(
      workspaces.map(scopeFor),
      typecheckScopes,
      workspaces.map(({ relativeCwd }) => relativeCwd)
    )
  }

  const workspace =
    selection.workspace !== project.topLevelWorkspace && isAstroWorkspace(selection.workspace)
      ? selection.workspace
      : project.topLevelWorkspace

  const typecheckScopes =
    workspace === project.topLevelWorkspace
      ? await resolveProjectTypecheckScopes(project)
      : await resolveProjectTypecheckScopes(project, [workspace])

  return finish([scopeFor(workspace)], typecheckScopes)
}
