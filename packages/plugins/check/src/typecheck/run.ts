import type { Writable }           from 'node:stream'

import type { TypecheckScope }     from './configuration.js'

import { typecheckProjectSources } from '@atls/yarn-plugin-typescript'
import { writeCompleted }          from '@atls/yarn-plugin-typescript'
import { writeManagedError }       from '@atls/yarn-plugin-typescript'

import { checkAstro }              from './astro.js'

export const runTypecheck = async (
  scopes: ReadonlyArray<TypecheckScope>,
  projectCwd: string,
  stdout: Writable,
  stderr: Writable
): Promise<number> => {
  const checkedConfigs = new Set(
    scopes.flatMap((scope) => (scope.kind === 'project' && scope.config ? [scope.config] : []))
  )
  let failed = false

  for await (const scope of scopes) {
    try {
      if (scope.kind === 'astro') {
        stdout.write(`Astro check (application scope): ${scope.workspace.relativeCwd}\n`)
        failed = (await checkAstro(scope.workspace, stdout, stderr)) !== 0 || failed
        continue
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
        failed = true
      } else {
        for (const reference of references) checkedConfigs.add(reference)
        writeCompleted({ stdout }, result)
        failed ||= result.exitCode !== 0
      }
    } catch (error) {
      stderr.write(`TypeCheck: ${error instanceof Error ? error.message : String(error)}\n`)
      failed = true
    }
  }

  return failed ? 1 : 0
}
