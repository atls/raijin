import type { Project }                  from '@yarnpkg/core'

import assert                            from 'node:assert/strict'
import { join }                          from 'node:path'
import { test }                          from 'node:test'

import { createCommandInput }            from '@atls/raijin/commands'

import { selectTargetGroups }            from '../../targets/selection.js'
import { createProject }                 from '../../tests/fixtures/project.js'
import { workspaces }                    from '../../tests/fixtures/project.js'
import { resolveProjectTypecheckScopes } from '../projects.js'
import { resolveTargetTypecheckScopes }  from '../projects.js'

const sharedRootConfig = {
  ...workspaces,
  'tsconfig.json': '{"include":["packages/**/*.ts"]}',
}
const independentAppConfig = {
  ...sharedRootConfig,
  'packages/app/tsconfig.json': '{"files":["source.ts"]}',
}
const mixedWorkspaces = {
  ...workspaces,
  'packages/app/package.json': '{"name":"app","dependencies":{"astro":"6.4.8"}}',
  'packages/lib/tsconfig.json': '{"files":["source.ts"]}',
}

const targetScopes = async (project: Project, ...targets: Array<string>) => {
  const [group] = await selectTargetGroups(
    project,
    createCommandInput({ cwd: project.cwd, source: 'explicit', targets })
  )

  assert.ok(group)

  return resolveTargetTypecheckScopes(project, group)
}

test('full-project check deduplicates a shared root TypeScript config', async (t) => {
  const { cwd, project } = await createProject(t, sharedRootConfig)
  const scopes = await resolveProjectTypecheckScopes(project)

  assert.deepEqual(
    scopes.map((scope) => scope.cwd),
    [cwd]
  )
})

test('full-project check includes an independent workspace TypeScript config', async (t) => {
  const { cwd, project } = await createProject(t, independentAppConfig)
  const scopes = await resolveProjectTypecheckScopes(project)

  assert.deepEqual(
    scopes.map((scope) => scope.cwd),
    [cwd, join(cwd, 'packages/app')]
  )
})

test('package directory selects its complete TypeScript project', async (t) => {
  const { cwd, project } = await createProject(t, independentAppConfig)
  const scopes = await targetScopes(project, 'packages/app', 'packages/app/source.ts')

  assert.deepEqual(
    scopes.map((scope) => [scope.kind, scope.cwd]),
    [['project', join(cwd, 'packages/app')]]
  )
})

test('one source file remains a TypeScript files-mode input', async (t) => {
  const { cwd, project } = await createProject(t, independentAppConfig)
  const scopes = await targetScopes(project, 'packages/app/source.ts')
  const [scope] = scopes

  assert.equal(scopes.length, 1)
  assert.ok(scope)
  assert.equal(scope.kind, 'files')
  assert.deepEqual(scope.files, [join(cwd, 'packages/app/source.ts')])
})

test('a mixed parent directory resolves the Astro app and a separate TypeScript project', async (t) => {
  const { cwd, project } = await createProject(t, mixedWorkspaces)
  const scopes = await targetScopes(project, 'packages')

  assert.deepEqual(
    scopes.map((scope) => [scope.kind, scope.cwd]),
    [
      ['astro', join(cwd, 'packages/app')],
      ['project', join(cwd, 'packages/lib')],
    ]
  )
})
