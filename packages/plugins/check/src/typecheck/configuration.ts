import type { TypecheckManifestPolicySource } from '@atls/yarn-plugin-typescript'
import type { Project }                       from '@yarnpkg/core'
import type { Workspace }                     from '@yarnpkg/core'

import { toNativeCwd }                        from '@atls/raijin/commands'
import { toPortablePath }                     from '@atls/raijin/filesystem'
import { resolveTypecheckProjectConfig }      from '@atls/yarn-plugin-typescript'

import { isAstroWorkspace }                   from './astro.js'

type CompilerScopeFields = {
  readonly cwd: string
  readonly config?: string
  readonly exclude?: (path: string) => boolean
  readonly manifestPolicySources: ReadonlyArray<TypecheckManifestPolicySource>
}

export type CompilerProjectScope = CompilerScopeFields & {
  readonly kind: 'project'
  readonly additionalFiles?: ReadonlyArray<string>
}

export type TypecheckScope =

    | CompilerProjectScope
    | { readonly kind: 'astro'; readonly workspace: Workspace; readonly cwd: string }
    | (CompilerScopeFields & { readonly kind: 'files'; readonly files: ReadonlyArray<string> })

export const createTypecheckScopeResolver = (project: Project) => {
  const projectCwd = toNativeCwd(project.cwd)
  const astroWorkspaces = new Set(project.workspaces.filter(isAstroWorkspace))
  const projects = new Map<string, Promise<CompilerProjectScope>>()
  const exclude =
    astroWorkspaces.size === 0
      ? undefined
      : (path: string): boolean => {
          const workspace = project.tryWorkspaceByFilePath(toPortablePath(path))

          return workspace !== null && astroWorkspaces.has(workspace)
        }

  const root = project.topLevelWorkspace
  const manifestSources = (owner: Workspace): ReadonlyArray<TypecheckManifestPolicySource> =>
    (owner === root ? [root] : [root, owner]).map(({ cwd, manifest }) => ({
      cwd: toNativeCwd(cwd),
      ...(Object.hasOwn(manifest.raw, 'typecheckSkipLibCheck')
        ? { typecheckSkipLibCheck: manifest.raw.typecheckSkipLibCheck }
        : {}),
    }))

  const manifestSourcesForPath = (path: string): ReadonlyArray<TypecheckManifestPolicySource> =>
    manifestSources(project.tryWorkspaceByFilePath(toPortablePath(path)) ?? root)

  const resolveCompilerProject = async (cwd: string): Promise<CompilerProjectScope> => {
    const config = await resolveTypecheckProjectConfig(cwd, projectCwd)

    return {
      kind: 'project',
      cwd,
      config,
      exclude,
      manifestPolicySources: manifestSourcesForPath(config ?? cwd),
    }
  }

  const compilerProject = async (cwd: string, owner?: Workspace): Promise<CompilerProjectScope> => {
    const pending = projects.get(cwd) ?? resolveCompilerProject(cwd)
    projects.set(cwd, pending)

    const scope = await pending

    return owner ? { ...scope, manifestPolicySources: manifestSources(owner) } : scope
  }

  const workspace = async (owner: Workspace): Promise<TypecheckScope> => {
    const cwd = toNativeCwd(owner.cwd)

    return astroWorkspaces.has(owner)
      ? { kind: 'astro', workspace: owner, cwd }
      : compilerProject(cwd)
  }

  return { compilerProject, manifestSourcesForPath, workspace }
}

export type TypecheckScopeResolver = ReturnType<typeof createTypecheckScopeResolver>
