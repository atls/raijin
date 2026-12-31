import type { TestContext }        from 'node:test'

import type { TypecheckResult }    from '../interfaces/result.js'

import assert                      from 'node:assert/strict'
import { join }                    from 'node:path'
import { test }                    from 'node:test'

import { ts }                      from '@atls/raijin/typescript'

import { typecheckProjectSources } from '../typecheck.js'
import { createProject }           from './containers/project.js'
import { hasDiagnostic }           from './specifications/diagnostics.js'

type CompletedResult = Extract<TypecheckResult, { kind: 'completed' }>

const assertCompleted: (result: TypecheckResult) => asserts result is CompletedResult = (
  result
) => {
  assert.equal(result.kind, 'completed')
}

const createPolicySolution = async (context: TestContext) =>
  createProject(context, {
    'tsconfig.json': '{"files":[],"references":[{"path":"./packages/app"}]}\n',
    'packages/app/tsconfig.json': JSON.stringify({
      compilerOptions: { composite: true, skipLibCheck: true },
      files: ['types/broken.d.ts'],
      references: [{ path: '../lib' }],
    }),
    'packages/app/types/broken.d.ts': 'export declare const appValue: AppMissingType\n',
    'packages/lib/tsconfig.json': JSON.stringify({
      compilerOptions: { composite: true, skipLibCheck: false },
      files: ['types/broken.d.ts'],
    }),
    'packages/lib/types/broken.d.ts': 'export declare const libValue: LibMissingType\n',
  })

test('returns completed project diagnostics with one exit code', async (t) => {
  const { cwd } = await createProject(t, {
    'tsconfig.json': '{"files":["index.ts"]}\n',
    'index.ts': 'export const value: string = 1\n',
  })

  const result = await typecheckProjectSources({ kind: 'project', cwd, projectCwd: cwd })

  assertCompleted(result)
  assert.equal(result.exitCode, 1)
  assert.equal(hasDiagnostic(result.diagnostics, 2322, '/index.ts'), true)
})

test('preserves each referenced project skipLibCheck when policy is absent', async (t) => {
  const { cwd } = await createPolicySolution(t)

  const result = await typecheckProjectSources({ kind: 'project', cwd, projectCwd: cwd })

  assertCompleted(result)
  assert.equal(hasDiagnostic(result.diagnostics, 2304, '/packages/app/types/broken.d.ts'), false)
  assert.equal(hasDiagnostic(result.diagnostics, 2304, '/packages/lib/types/broken.d.ts'), true)
})

test('applies the nearest explicit project policy to every referenced project', async (t) => {
  const { cwd } = await createPolicySolution(t)
  const workspaceCwd = join(cwd, 'packages/app')

  const result = await typecheckProjectSources({
    kind: 'project',
    cwd,
    projectCwd: cwd,
    manifestPolicySources: [
      { cwd, typecheckSkipLibCheck: false },
      { cwd: workspaceCwd, typecheckSkipLibCheck: true },
    ],
  })

  assertCompleted(result)
  assert.equal(result.exitCode, 0)
  assert.equal(hasDiagnostic(result.diagnostics, 2304), false)
})

test('applies absence, true, and false policy semantics in exact-file mode', async (t) => {
  const { cwd } = await createProject(t, {
    'tsconfig.json': JSON.stringify({
      compilerOptions: { skipLibCheck: true },
      files: ['types/broken.d.ts'],
    }),
    'types/broken.d.ts': 'export declare const value: MissingType\n',
  })
  const input = {
    kind: 'files',
    cwd,
    projectCwd: cwd,
    files: [join(cwd, 'types/broken.d.ts')],
  } as const

  const absent = await typecheckProjectSources(input)
  const explicitTrue = await typecheckProjectSources({
    ...input,
    manifestPolicySources: [{ cwd, typecheckSkipLibCheck: true }],
  })
  const explicitFalse = await typecheckProjectSources({
    ...input,
    manifestPolicySources: [{ cwd, typecheckSkipLibCheck: false }],
  })

  assertCompleted(absent)
  assertCompleted(explicitTrue)
  assertCompleted(explicitFalse)
  assert.equal(hasDiagnostic(absent.diagnostics, 2304), false)
  assert.equal(hasDiagnostic(explicitTrue.diagnostics, 2304), false)
  assert.equal(hasDiagnostic(explicitFalse.diagnostics, 2304, '/types/broken.d.ts'), true)
})

test('returns a managed error for invalid policy before provider work', async () => {
  const cwd = '/workspace/package'
  const result = await typecheckProjectSources({
    kind: 'files',
    cwd,
    projectCwd: cwd,
    files: ['/workspace/package/index.ts'],
    manifestPolicySources: [{ cwd, typecheckSkipLibCheck: 'true' }],
  })

  assert.deepEqual(result, { kind: 'error', reason: 'invalid-policy', cwd })
})

test('returns missing-project in both command modes', async (t) => {
  const { cwd } = await createProject(t, { 'index.ts': 'export const value = true\n' })

  assert.deepEqual(await typecheckProjectSources({ kind: 'project', cwd, projectCwd: cwd }), {
    kind: 'error',
    reason: 'missing-project',
    cwd,
  })
  assert.deepEqual(
    await typecheckProjectSources({
      kind: 'files',
      cwd,
      projectCwd: cwd,
      files: [join(cwd, 'index.ts')],
    }),
    { kind: 'error', reason: 'missing-project', cwd }
  )
})

test('propagates unexpected TypeScript provider failures', async (t) => {
  const { cwd } = await createProject(t, { 'index.ts': 'export const value = true\n' })

  t.mock.method(ts.sys, 'fileExists', () => {
    throw new Error('provider failed')
  })

  await assert.rejects(
    typecheckProjectSources({ kind: 'project', cwd, projectCwd: cwd }),
    /provider failed/
  )
})
