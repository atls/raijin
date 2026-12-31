import type { WorkspaceCommandContext } from '@atls/raijin/commands'

import type { CheckSelection }          from './plan.js'

import { createCheckPlan }              from './plan.js'
import { runCheckPolicy }               from './policy.js'

export const runCheck = async (
  context: WorkspaceCommandContext,
  selection: CheckSelection,
  verify: boolean
): Promise<number> => {
  const { invocation, stdout, stderr } = context
  const plan = await createCheckPlan(invocation.yarn.project, selection)

  if (plan.scopes.length === 0) {
    stdout.write('No workspaces changed\n')

    return 0
  }

  for (const workspace of plan.checking) stdout.write(`Checking ${workspace}\n`)

  return runCheckPolicy(plan, { verify, stdout, stderr })
}
