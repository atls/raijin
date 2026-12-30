import type { TestScenario }    from '@atls/yarn-plugin-test'
import type { Writable }        from 'node:stream'

import type { CheckPlan }       from './plan.js'
import type { TestCheckScope }  from './plan.js'

import { toNativePath }         from '@atls/raijin/filesystem'
import { formatProjectSources } from '@atls/yarn-plugin-format'
import { lintProjectSources }   from '@atls/yarn-plugin-lint'
import { writeLintResult }      from '@atls/yarn-plugin-lint'
import { discoverProjectTests } from '@atls/yarn-plugin-test'
import { testProject }          from '@atls/yarn-plugin-test'

import { runTypecheck }         from './typecheck/run.js'

type CheckStage = {
  readonly name: string
  readonly run: () => Promise<number>
}

type CheckPolicyOptions = {
  readonly verify: boolean
  readonly stdout: Writable
  readonly stderr: Writable
}

const runStage = async ({ name, run }: CheckStage, stderr: Writable): Promise<number> => {
  try {
    return await run()
  } catch (error) {
    stderr.write(`${name}: ${error instanceof Error ? error.message : String(error)}\n`)

    return 1
  }
}

export const runCheckStages = async (
  stages: ReadonlyArray<CheckStage>,
  stdout: Writable,
  stderr: Writable
): Promise<number> => {
  let failed = false

  for await (const stage of stages) {
    stdout.write(`${stage.name}\n`)
    failed = (await runStage(stage, stderr)) !== 0 || failed
  }

  return failed ? 1 : 0
}

const runScopes = async <Scope>(
  scopes: ReadonlyArray<Scope>,
  name: string,
  stderr: Writable,
  run: (scope: Scope) => Promise<number>
): Promise<number> => {
  let failed = false

  for await (const scope of scopes) {
    failed = (await runStage({ name, run: async () => run(scope) }, stderr)) !== 0 || failed
  }

  return failed ? 1 : 0
}

const runTestScenario = async (
  scopes: ReadonlyArray<TestCheckScope>,
  { projectCwd, workspaceCwds }: CheckPlan,
  { stdout, stderr }: CheckPolicyOptions,
  scenario: TestScenario
): Promise<number> => {
  const checkedFiles = new Set<string>()

  return runScopes(scopes, `Test:${scenario}`, stderr, async ({ cwd, input }) => {
    const testSelection = { rootCwd: projectCwd, workspaceCwds, cwd, input, scenario }
    const selected = await discoverProjectTests(testSelection)
    const selectedFiles = selected.filter((file) => !checkedFiles.has(file))

    if (selectedFiles.length === 0) return 0

    const result = await testProject({ ...testSelection, selectedFiles, reporter: 'spec', stdout })

    if (result.status === 'provider-failed') {
      stderr.write(`${result.failure.name}: ${result.failure.message}\n`)
    } else {
      for (const file of selectedFiles) checkedFiles.add(file)
    }

    return result.terminal.exitCode
  })
}

export const runCheckPolicy = async (
  plan: CheckPlan,
  options: CheckPolicyOptions
): Promise<number> => {
  const { projectCwd, workspacePackageNames, scopes, typecheckScopes, testScopes } = plan
  const { verify, stdout, stderr } = options

  return runCheckStages(
    [
      {
        name: 'Format',
        run: async () =>
          runScopes(scopes, 'Format', stderr, async ({
            cwd,
            pnpIgnorePatterns,
            targets,
            exclude,
          }) => {
            const result = await formatProjectSources({
              cwd,
              pnpIgnorePatterns,
              exclude,
              targets,
              write: !verify,
              workspacePackageNames,
            })

            const drift = result.files.filter(({ status }) => status === 'changed')

            if (verify) {
              drift.forEach(({ file }) => stderr.write(`Format drift: ${file}\n`))
            }

            return verify && drift.length > 0 ? 1 : 0
          }),
      },
      {
        name: 'Lint',
        run: async () =>
          runScopes(scopes, 'Lint', stderr, async ({
            cwd,
            pnpIgnorePatterns,
            targets,
            exclude,
          }) => {
            const result = await lintProjectSources({
              rootCwd: projectCwd,
              cwd,
              pnpIgnorePatterns,
              exclude,
              targets: targets ? targets.targets.map(({ path }) => toNativePath(path)) : [cwd],
            })

            writeLintResult({ stdout, stderr }, result)

            return result.terminal.exitCode
          }),
      },
      {
        name: 'TypeCheck',
        run: async () => runTypecheck(typecheckScopes, projectCwd, stdout, stderr),
      },
      ...(testScopes.length === 0
        ? []
        : (['unit', 'integration'] as const).map((scenario): CheckStage => ({
            name: `Test:${scenario}`,
            run: async () => runTestScenario(testScopes, plan, options, scenario),
          }))),
    ],
    stdout,
    stderr
  )
}
