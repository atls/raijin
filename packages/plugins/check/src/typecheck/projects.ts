import type { TypecheckScope }          from '@atls/yarn-plugin-typescript'
import type { Project }                 from '@yarnpkg/core'
import type { Workspace }               from '@yarnpkg/core'

import type { TargetGroup }             from '../targets/selection.js'
import type { TypecheckScopeResolver }  from './configuration.js'

import { createTypecheckScopeResolver } from './configuration.js'
import { collectTargetTypecheckScopes } from './targets.js'

const mergeScopes = (
  scopes: ReadonlyArray<TypecheckScope>,
  resolver: TypecheckScopeResolver
): ReadonlyArray<TypecheckScope> => {
  const selected = new Map<string, TypecheckScope>()

  for (const scope of scopes) {
    if (scope.kind === 'astro') {
      selected.set(`astro:${scope.cwd}`, scope)
      continue
    }

    const key = scope.config ? `config:${scope.config}` : `directory:${scope.cwd}`
    const previous = selected.get(key)

    if (!previous || previous.kind === 'astro') {
      selected.set(key, scope)
      continue
    }

    const files = [
      ...new Set([
        ...(previous.kind === 'files' ? previous.files : (previous.additionalFiles ?? [])),
        ...(scope.kind === 'files' ? scope.files : (scope.additionalFiles ?? [])),
      ]),
    ]

    const manifestPolicySources =
      previous.manifestPolicySources.at(-1)?.cwd === scope.manifestPolicySources.at(-1)?.cwd
        ? previous.manifestPolicySources
        : resolver.manifestSourcesForPath(scope.config ?? scope.cwd)
    const projectScope = previous.kind === 'project' ? previous : scope

    selected.set(
      key,
      projectScope.kind === 'project'
        ? {
            ...projectScope,
            manifestPolicySources,
            ...(files.length > 0 ? { additionalFiles: files } : {}),
          }
        : { ...previous, kind: 'files', manifestPolicySources, files }
    )
  }

  return [...selected.values()]
}

export const resolveProjectTypecheckScopes = async (
  project: Project,
  workspaces: ReadonlyArray<Workspace> = project.workspaces
): Promise<ReadonlyArray<TypecheckScope>> => {
  const resolver = createTypecheckScopeResolver(project)
  const scopes = await Promise.all(workspaces.map(resolver.workspace))

  if (!workspaces.includes(project.topLevelWorkspace)) return mergeScopes(scopes, resolver)

  const configured = scopes.filter((scope) => scope.kind === 'astro' || scope.config)

  return mergeScopes(
    configured.length > 0 ? configured : [await resolver.workspace(project.topLevelWorkspace)],
    resolver
  )
}

export const resolveTargetTypecheckScopes = async (
  project: Project,
  ...groups: ReadonlyArray<TargetGroup>
): Promise<ReadonlyArray<TypecheckScope>> => {
  const resolver = createTypecheckScopeResolver(project)
  const scopes = await Promise.all(
    groups.map(async (group) => collectTargetTypecheckScopes(project, group, resolver))
  )

  return mergeScopes(scopes.flat(), resolver)
}
