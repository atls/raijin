import type { Writable }           from 'node:stream'

import type { FormatProjectInput } from './interfaces/input.js'

import { formatProjectSources }    from './project.js'

type FormatPlan = {
  readonly scopes: ReadonlyArray<
    Pick<FormatProjectInput, 'cwd' | 'exclude' | 'pnpIgnorePatterns' | 'targets'>
  >
  readonly workspacePackageNames: ReadonlyArray<string>
}

export const createFormatStage = (
  { scopes, workspacePackageNames }: FormatPlan,
  { verify, stderr }: { readonly verify: boolean; readonly stderr: Writable }
) => ({
  name: 'Format',
  tasks: scopes.map((scope) => async () => {
    const { files } = await formatProjectSources({
      ...scope,
      write: !verify,
      workspacePackageNames,
    })
    if (!verify) return 0

    const drift = files.filter(({ status }) => status === 'changed')
    for (const { file } of drift) stderr.write(`Format drift: ${file}\n`)

    return drift.length > 0 ? 1 : 0
  }),
})
