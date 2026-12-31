import type { Writable }        from 'node:stream'

import type { CheckPlan }       from './plan.js'

import { createFormatStage }    from '@atls/yarn-plugin-format'
import { createLintStage }      from '@atls/yarn-plugin-lint'
import { createTestStages }     from '@atls/yarn-plugin-test'
import { createTypecheckStage } from '@atls/yarn-plugin-typescript'

type CheckStage = {
  readonly name: string
  readonly tasks: ReadonlyArray<() => Promise<number>>
}

type CheckPolicyOptions = {
  readonly verify: boolean
  readonly stdout: Writable
  readonly stderr: Writable
}

export const runCheckStages = async (
  stages: ReadonlyArray<CheckStage>,
  stdout: Writable,
  stderr: Writable
): Promise<number> => {
  let failed = false

  for await (const { name, tasks } of stages) {
    stdout.write(`${name}\n`)

    for await (const run of tasks) {
      try {
        if ((await run()) !== 0) failed = true
      } catch (error) {
        stderr.write(`${name}: ${error instanceof Error ? error.message : String(error)}\n`)
        failed = true
      }
    }
  }

  return failed ? 1 : 0
}

export const runCheckPolicy = async (
  plan: CheckPlan,
  options: CheckPolicyOptions
): Promise<number> =>
  runCheckStages(
    [
      createFormatStage(plan, options),
      createLintStage(plan, options),
      createTypecheckStage(plan, options),
      ...createTestStages(plan, options),
    ],
    options.stdout,
    options.stderr
  )
