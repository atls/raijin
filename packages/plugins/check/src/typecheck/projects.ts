import type { TypecheckManifestPolicySource } from '@atls/yarn-plugin-typescript'
import type { Project }                       from '@yarnpkg/core'
import type { Workspace }                     from '@yarnpkg/core'

import type { TargetGroup }                   from '../targets/selection.js'

import { extname }                            from 'node:path'
import { dirname }                            from 'node:path'

import { ppath }                              from '@yarnpkg/fslib'
import { UsageError }                         from 'clipanion'

import { toNativeCwd }                        from '@atls/raijin/commands'
import { toNativePath }                       from '@atls/raijin/filesystem'
import { toPortablePath }                     from '@atls/raijin/filesystem'
import { resolveTypecheckProjectConfig }      from '@atls/yarn-plugin-typescript'

import { isAstroWorkspace }                   from './astro.js'

type TypecheckScopeFields = {
  readonly cwd: string
  readonly exclude?: (path: string) => boolean
  readonly manifestPolicySources: ReadonlyArray<TypecheckManifestPolicySource>
}

export type TypecheckScope =

    | { readonly kind: 'astro'; readonly workspace: Workspace; readonly cwd: string }
    | (TypecheckScopeFields & { readonly kind: 'files'; readonly files: ReadonlyArray<string> })
    | (TypecheckScopeFields & { readonly kind: 'project' })

export const astroScope = (workspace: Workspace): TypecheckScope => ({
  kind: 'astro',
  workspace,
  cwd: toNativeCwd(workspace.cwd),
})

export const excludeAstroSources = (project: Project) => {
  if (!project.workspaces.some(isAstroWorkspace)) return undefined

  return (path: string): boolean => {
    const workspace = project.tryWorkspaceByFilePath(toPortablePath(path))

    return workspace !== null && isAstroWorkspace(workspace)
  }
}

export const getTypecheckManifestSources = (
  project: Project,
  workspace: Workspace
): ReadonlyArray<TypecheckManifestPolicySource> =>
  [project.topLevelWorkspace, workspace].map(({ cwd, manifest }) => ({
    cwd: toNativeCwd(cwd),
    ...(Object.hasOwn(manifest.raw, 'typecheckSkipLibCheck')
      ? { typecheckSkipLibCheck: manifest.raw.typecheckSkipLibCheck }
      : {}),
  }))

const resolveWorkspaceTypecheckScopes = async (
  project: Project,
  workspaces: ReadonlyArray<Workspace>,
  seen: Set<string>,
  exclude: TypecheckScopeFields['exclude']
): Promise<Array<TypecheckScope>> => {
  const projectCwd = toNativeCwd(project.cwd)
  const scopes: Array<TypecheckScope> = []

  for await (const workspace of workspaces) {
    if (isAstroWorkspace(workspace)) {
      scopes.push(astroScope(workspace))
      continue
    }
    const config = await resolveTypecheckProjectConfig(toNativeCwd(workspace.cwd), projectCwd)

    if (!config || seen.has(config)) {
      continue
    }

    seen.add(config)

    const owner =
      project.tryWorkspaceByFilePath(toPortablePath(config)) ?? project.topLevelWorkspace

    scopes.push({
      kind: 'project',
      exclude,
      cwd: dirname(config),
      manifestPolicySources: getTypecheckManifestSources(project, owner),
    })
  }

  return scopes
}

export const resolveProjectTypecheckScopes = async (
  project: Project
): Promise<ReadonlyArray<TypecheckScope>> => {
  const exclude = excludeAstroSources(project)
  const scopes = await resolveWorkspaceTypecheckScopes(
    project,
    project.workspaces,
    new Set(),
    exclude
  )
  const projectCwd = toNativeCwd(project.cwd)

  return scopes.length > 0 || exclude !== undefined
    ? scopes
    : [
        {
          kind: 'project',
          cwd: projectCwd,
          manifestPolicySources: [{ cwd: projectCwd }],
        },
      ]
}

export const resolveTargetTypecheckScopes = async (
  project: Project,
  group: TargetGroup
): Promise<ReadonlyArray<TypecheckScope>> => {
  const projectCwd = toNativeCwd(project.cwd)
  const sources = getTypecheckManifestSources(project, group.workspace)
  if (
    project.workspaces.some(isAstroWorkspace) &&
    group.directories.targets.some(({ path }) => path === project.cwd)
  ) {
    return resolveProjectTypecheckScopes(project)
  }

  const exclude = excludeAstroSources(project)
  const seenProjects = new Set<string>()
  const descendants = exclude
    ? project.workspaces.filter(
        (workspace) =>
          workspace !== group.workspace &&
          group.directories.targets.some(({ path }) => ppath.contains(path, workspace.cwd) !== null)
      )
    : []
  const scopes = await resolveWorkspaceTypecheckScopes(project, descendants, seenProjects, exclude)

  if (isAstroWorkspace(group.workspace)) {
    return [astroScope(group.workspace), ...scopes]
  }

  for await (const target of group.directories.targets) {
    const cwd = toNativePath(target.path)
    const config = await resolveTypecheckProjectConfig(cwd, projectCwd)
    const identity = config ?? cwd

    const checkableDescendant = descendants.some((workspace) => {
      const workspaceCwd = toNativeCwd(workspace.cwd)

      return (
        ppath.contains(target.path, workspace.cwd) !== null &&
        scopes.some((scope) => scope.cwd === workspaceCwd)
      )
    })

    if (!seenProjects.has(identity) && (config || !checkableDescendant)) {
      seenProjects.add(identity)
      scopes.push({ kind: 'project', cwd, exclude, manifestPolicySources: sources })
    }
  }

  const fileGroups = new Map<
    string,
    {
      cwd: string
      files: Array<string>
    }
  >()

  for await (const target of group.files.targets) {
    const file = toNativePath(target.path)
    if (extname(file) === '.astro') {
      throw new UsageError(
        `Cannot determine an Astro application for ${target.request}. Select the workspace that declares astro directly.`
      )
    }

    const cwd = dirname(file)
    const config = await resolveTypecheckProjectConfig(cwd, projectCwd)
    const identity = config ?? cwd

    if (seenProjects.has(identity)) {
      continue
    }

    const files = fileGroups.get(identity) ?? { cwd, files: [] }

    files.files.push(file)
    fileGroups.set(identity, files)
  }

  scopes.push(
    ...[...fileGroups.values()].map(({ cwd, files }) => ({
      kind: 'files' as const,
      cwd,
      files,
      exclude,
      manifestPolicySources: sources,
    }))
  )

  return scopes
}
