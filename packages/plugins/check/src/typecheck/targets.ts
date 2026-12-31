import type { TypecheckScope }         from '@atls/yarn-plugin-typescript'
import type { Project }                from '@yarnpkg/core'

import type { TargetGroup }            from '../targets/selection.js'
import type { TypecheckScopeResolver } from './configuration.js'

import { dirname }                     from 'node:path'
import { extname }                     from 'node:path'

import { ppath }                       from '@yarnpkg/fslib'
import { UsageError }                  from 'clipanion'

import { toNativePath }                from '@atls/raijin/filesystem'
import { isAstroWorkspace }            from '@atls/yarn-plugin-typescript'

export const collectTargetTypecheckScopes = async (
  project: Project,
  group: TargetGroup,
  resolver: TypecheckScopeResolver
): Promise<ReadonlyArray<TypecheckScope>> => {
  const { workspace, directories, files } = group
  const scopes: Array<TypecheckScope> = []
  const descendants = new Set(
    project.workspaces.filter(
      (candidate) =>
        candidate !== workspace &&
        directories.targets.some(({ path }) => ppath.contains(path, candidate.cwd) !== null)
    )
  )
  const checkable = new Set<typeof workspace>()

  for await (const candidate of descendants) {
    const scope = await resolver.workspace(candidate)

    if (scope.kind === 'astro' || scope.config) {
      checkable.add(candidate)
      scopes.push(scope)
    }
  }

  if (isAstroWorkspace(workspace)) {
    return [await resolver.workspace(workspace), ...scopes]
  }

  for await (const target of directories.targets) {
    const scope = await resolver.compilerProject(toNativePath(target.path), workspace)
    const checksDescendant = [...checkable].some(
      ({ cwd }) => ppath.contains(target.path, cwd) !== null
    )

    if (scope.config || !checksDescendant) scopes.push(scope)
  }

  for await (const target of files.targets) {
    const file = toNativePath(target.path)

    if (extname(file) === '.astro') {
      throw new UsageError(
        `Cannot determine an Astro application for ${target.request}. Select the workspace that declares astro directly.`
      )
    }

    scopes.push({
      ...(await resolver.compilerProject(dirname(file), workspace)),
      kind: 'files',
      files: [file],
    })
  }

  return scopes
}
