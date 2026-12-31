import type { WorkspaceCommandContext } from '@atls/raijin/commands'

import type { TestProjectInput }        from './interfaces/input.js'

import { discoverProjectTests }         from './discovery/index.js'
import { testProject }                  from './project/index.js'

type TestPlan = {
  readonly projectCwd: string
  readonly workspaceCwds: ReadonlyArray<string>
  readonly testScopes: ReadonlyArray<Pick<TestProjectInput, 'cwd' | 'input'>>
}

export const createTestStages = (
  { projectCwd, workspaceCwds, testScopes }: TestPlan,
  { stdout, stderr }: Pick<WorkspaceCommandContext, 'stderr' | 'stdout'>
) => {
  if (testScopes.length === 0) return []

  return (['unit', 'integration'] as const).map((scenario) => {
    const checkedFiles = new Set<string>()

    return {
      name: `Test:${scenario}`,
      tasks: testScopes.map(({ cwd, input }) =>
        async () => {
          const selection = { rootCwd: projectCwd, workspaceCwds, cwd, input, scenario }
          const selected = await discoverProjectTests(selection)
          const selectedFiles = selected.filter((file) => !checkedFiles.has(file))

          if (selectedFiles.length === 0) return 0

          const result = await testProject({
            ...selection,
            selectedFiles,
            reporter: 'spec',
            stdout,
          })
          if (result.status === 'provider-failed') {
            stderr.write(`${result.failure.name}: ${result.failure.message}\n`)
          } else {
            for (const file of selectedFiles) checkedFiles.add(file)
          }

          return result.terminal.exitCode
        }),
    }
  })
}
