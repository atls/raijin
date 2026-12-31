import type { Project }                  from '@yarnpkg/core'

import assert                            from 'node:assert/strict'
import { join }                          from 'node:path'
import { test }                          from 'node:test'

import { createCommandInput }            from '@atls/raijin/commands'

import { selectTargetGroups }            from '../../targets/selection.js'
import { createProject }                 from '../../tests/containers/project.js'
import { resolveProjectTypecheckScopes } from '../projects.js'
import { resolveTargetTypecheckScopes }  from '../projects.js'
import { independentAppConfig }          from './fixtures/configs.js'
import { mixedWorkspaces }               from './fixtures/configs.js'
import { sharedRootConfig }              from './fixtures/configs.js'

const targetScopes = async (project: Project, ...targets: Array<string>) => {
  const groups = await selectTargetGroups(
    project,
    createCommandInput({ cwd: project.cwd, source: 'explicit', targets })
  )

  return resolveTargetTypecheckScopes(project, ...groups)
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
