import type { Workspace } from '@yarnpkg/core'
import type { Writable }  from 'node:stream'

import { scriptUtils }    from '@yarnpkg/core'
import { structUtils }    from '@yarnpkg/core'

const astro = structUtils.makeIdent(null, 'astro')
const check = structUtils.makeIdent('astrojs', 'check')
const typescript = structUtils.makeIdent(null, 'typescript')

export const isAstroWorkspace = (workspace: Workspace): boolean =>
  Boolean(
    workspace.manifest.dependencies.has(astro.identHash) ||
    workspace.manifest.devDependencies.has(astro.identHash)
  )

export const checkAstro = async (
  workspace: Workspace,
  stdout: Writable,
  stderr: Writable
): Promise<number> => {
  await workspace.project.restoreInstallState()
  const binaries = await scriptUtils.getWorkspaceAccessibleBinaries(workspace)
  const application = structUtils.stringifyIdent(workspace.anchoredLocator)

  for (const [binary, ident] of [
    ['astro', astro],
    ['astro-check', check],
    ['tsc', typescript],
  ] as const) {
    if (binaries.get(binary)?.[0].identHash !== ident.identHash) {
      throw new Error(
        `Astro check for ${application} needs a workspace dependency on ${structUtils.stringifyIdent(ident)} providing ${binary}`
      )
    }
  }

  return scriptUtils.executeWorkspaceAccessibleBinary(workspace, 'astro', ['check'], {
    cwd: workspace.cwd,
    stdin: null,
    stdout,
    stderr,
    packageAccessibleBinaries: binaries,
  })
}
