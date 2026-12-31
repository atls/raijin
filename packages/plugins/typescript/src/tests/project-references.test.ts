import assert                       from 'node:assert/strict'
import { realpath }                 from 'node:fs/promises'
import { symlink }                  from 'node:fs/promises'
import { join }                     from 'node:path'
import { test }                     from 'node:test'

import { ts }                       from '@atls/raijin/typescript'

import { checkProject }             from '../project.js'
import { createProject }            from './containers/project.js'
import { canonicalReferenceFiles }  from './fixtures/project-references.js'
import { sharedReferenceFiles }     from './fixtures/project-references.js'
import { transitiveReferenceFiles } from './fixtures/project-references.js'
import { assertDiagnostics }        from './specifications/diagnostics.js'
import { hasDiagnostic }            from './specifications/diagnostics.js'

test('skips a reference selected by its canonical path and checks other references recursively', async (t) => {
  const { cwd } = await createProject(t, canonicalReferenceFiles)

  await symlink(join(cwd, 'planned'), join(cwd, 'planned-link'), 'junction')
  const plannedConfig = await realpath(join(cwd, 'planned/tsconfig.json'))
  const diagnostics = checkProject(
    { kind: 'project', cwd, projectCwd: cwd, skipReference: (config) => config === plannedConfig },
    undefined,
    ts
  )

  assertDiagnostics(diagnostics)
  assert.equal(hasDiagnostic(diagnostics, 2322, '/root.ts'), true)
  assert.equal(hasDiagnostic(diagnostics, 2322, '/included/index.ts'), true)
  assert.equal(hasDiagnostic(diagnostics, 2322, '/nested/index.ts'), true)
  assert.equal(diagnostics.length, 3)
})

test('checks transitive TypeScript-resolved references without prebuilt output or writes', async (t) => {
  const { cwd, snapshot } = await createProject(t, transitiveReferenceFiles)
  const before = await snapshot()

  const diagnostics = checkProject({ kind: 'project', cwd, projectCwd: cwd }, undefined, ts)

  assertDiagnostics(diagnostics)
  assert.equal(hasDiagnostic(diagnostics, 2322, '/root.ts'), true)
  assert.equal(hasDiagnostic(diagnostics, 2322, '/packages/app/src/index.ts'), true)
  assert.equal(hasDiagnostic(diagnostics, 2322, '/packages/lib/src/index.ts'), true)
  assert.equal(hasDiagnostic(diagnostics, 2307, '/packages/app/src/index.ts'), false)
  assert.equal(hasDiagnostic(diagnostics, 6305, '/packages/app/src/index.ts'), false)
  assert.deepEqual(await snapshot(), before)
})

test('checks a shared TypeScript-resolved reference once', async (t) => {
  const { cwd } = await createProject(t, sharedReferenceFiles)
  const sharedSource = ts.sys.resolvePath(join(cwd, 'packages/shared/src/index.ts'))
  let sharedChecks = 0
  const { getPreEmitDiagnostics } = ts
  const typescript = new Proxy(ts, {
    get: (runtime, property, receiver) => {
      if (property === 'getPreEmitDiagnostics') {
        return (...args: Parameters<typeof ts.getPreEmitDiagnostics>) => {
          if (args[0].getRootFileNames().includes(sharedSource)) {
            sharedChecks += 1
          }

          return getPreEmitDiagnostics(...args)
        }
      }

      return Reflect.get(runtime, property, receiver) as unknown
    },
  })

  const diagnostics = checkProject({ kind: 'project', cwd, projectCwd: cwd }, undefined, typescript)

  assertDiagnostics(diagnostics)
  assert.equal(hasDiagnostic(diagnostics, 2322, '/packages/left/src/index.ts'), true)
  assert.equal(hasDiagnostic(diagnostics, 2322, '/packages/right/src/index.ts'), true)
  assert.equal(hasDiagnostic(diagnostics, 2322, '/packages/shared/src/index.ts'), true)
  assert.equal(sharedChecks, 1)
})

test('keeps project configuration failures as TypeScript diagnostics', async (t) => {
  const { cwd } = await createProject(t, {
    'tsconfig.json': '{"files":[],"references":[{"path":"./broken"}]}\n',
    'broken/tsconfig.json': JSON.stringify({
      compilerOptions: { composite: true, unknownOption: true },
      files: [],
    }),
  })

  const diagnostics = checkProject({ kind: 'project', cwd, projectCwd: cwd }, undefined, ts)

  assertDiagnostics(diagnostics)
  assert.equal(hasDiagnostic(diagnostics, 5023), true)
})
