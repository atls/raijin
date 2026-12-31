import type { WorkspaceCommandContext } from '@atls/raijin/commands'

import type { TypecheckScope }          from './interfaces/scope.js'

import { checkAstro }                   from './astro.js'
import { writeCompleted }               from './presenters/completed.jsx'
import { writeManagedError }            from './presenters/error.js'
import { typecheckProjectSources }      from './typecheck.js'

type TypecheckPlan = {
  readonly projectCwd: string
  readonly typecheckScopes: ReadonlyArray<TypecheckScope>
}

export const createTypecheckStage = (
  { typecheckScopes: scopes, projectCwd }: TypecheckPlan,
  { stdout, stderr }: Pick<WorkspaceCommandContext, 'stderr' | 'stdout'>
) => {
  const checkedConfigs = new Set(
    scopes.flatMap((scope) => (scope.kind === 'project' && scope.config ? [scope.config] : []))
  )

  return {
    name: 'TypeCheck',
    tasks: scopes.map((scope) => async () => {
      if (scope.kind === 'astro') {
        stdout.write(`Astro check (application scope): ${scope.workspace.relativeCwd}\n`)
        return checkAstro(scope.workspace, stdout, stderr)
      }

      const references = new Set<string>()
      const skipReference = (config: string): boolean => {
        if (checkedConfigs.has(config) || references.has(config)) return true

        references.add(config)

        return false
      }

      const result = await typecheckProjectSources({
        cwd: scope.cwd,
        projectCwd,
        exclude: scope.exclude,
        manifestPolicySources: scope.manifestPolicySources,
        ...(scope.kind === 'files'
          ? { kind: 'files' as const, files: scope.files }
          : { kind: 'project' as const, additionalFiles: scope.additionalFiles, skipReference }),
      })

      if (result.kind === 'error') {
        writeManagedError({ stderr }, result)
        return 1
      }

      for (const reference of references) checkedConfigs.add(reference)
      writeCompleted({ stdout }, result)
      return result.exitCode
    }),
  }
}
