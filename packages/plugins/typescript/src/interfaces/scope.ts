import type { Workspace }                     from '@yarnpkg/core'

import type { TypecheckManifestPolicySource } from './input.js'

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
