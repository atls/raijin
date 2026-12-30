import assert                from 'node:assert/strict'
import { realpath }          from 'node:fs/promises'
import { rm }                from 'node:fs/promises'
import { join }              from 'node:path'
import { test }              from 'node:test'

import { ts }                from '@atls/raijin/typescript'

import { checkProject }      from '../project.js'
import { createProject }     from './fixtures/project.js'
import { readTree }          from './fixtures/project.js'
import { assertDiagnostics } from './specifications/diagnostics.js'
import { hasDiagnostic }     from './specifications/diagnostics.js'

test('checks selected files with the configured project roots and references', async (t) => {
  const cwd = await createProject({
    'tsconfig.json': JSON.stringify({
      include: ['src/**/*.ts'],
      references: [{ path: './lib' }],
    }),
    'src/globals.d.ts': 'declare const statusCode: number\n',
    'scripts/selected.ts': 'export const selected: string = statusCode\n',
    'scripts/unselected.ts': 'export const unselected: string = true\n',
    'lib/tsconfig.json': JSON.stringify({
      compilerOptions: { composite: true },
      files: ['index.ts'],
    }),
    'lib/index.ts': 'export const lib: string = true\n',
  })

  t.after(async () => rm(cwd, { recursive: true, force: true }))

  const diagnostics = checkProject(
    { kind: 'project', cwd, projectCwd: cwd, additionalFiles: [join(cwd, 'scripts/selected.ts')] },
    undefined,
    ts
  )

  assertDiagnostics(diagnostics)
  assert.equal(hasDiagnostic(diagnostics, 2322, '/scripts/selected.ts'), true)
  assert.equal(hasDiagnostic(diagnostics, 2322, '/lib/index.ts'), true)
  assert.equal(diagnostics.length, 2)
})

test('skips checking a planned reference and still checks other references recursively', async (t) => {
  const cwd = await createProject({
    'tsconfig.json': JSON.stringify({
      files: ['root.ts'],
      references: [{ path: './planned' }, { path: './included' }],
    }),
    'root.ts': 'export const root: string = true\n',
    'planned/tsconfig.json': '{"compilerOptions":{"composite":true},"files":["index.ts"]}\n',
    'planned/index.ts': 'export const planned: string = true\n',
    'included/tsconfig.json': JSON.stringify({
      compilerOptions: { composite: true },
      files: ['index.ts'],
      references: [{ path: '../nested' }],
    }),
    'included/index.ts': 'export const included: string = true\n',
    'nested/tsconfig.json': '{"compilerOptions":{"composite":true},"files":["index.ts"]}\n',
    'nested/index.ts': 'export const nested: string = true\n',
  })

  t.after(async () => rm(cwd, { recursive: true, force: true }))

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
  const cwd = await createProject({
    'tsconfig.json': '{"files":["root.ts"],"references":[{"path":"./packages/app"}]}\n',
    'root.ts': 'export const root: string = 1\n',
    'packages/app/tsconfig.json': JSON.stringify({
      compilerOptions: {
        composite: true,
        declaration: true,
        declarationMap: true,
        incremental: true,
        outDir: 'dist',
        rootDir: 'src',
        sourceMap: true,
      },
      files: ['src/index.ts'],
      references: [{ path: '../lib' }],
    }),
    'packages/app/src/index.ts':
      "import { lib } from '../../lib/dist/index.js'\n\nexport const app: number = 'app'\nexport { lib }\n",
    'packages/lib/tsconfig.json': JSON.stringify({
      compilerOptions: {
        composite: true,
        declaration: true,
        declarationMap: true,
        incremental: true,
        outDir: 'dist',
        rootDir: 'src',
        sourceMap: true,
      },
      files: ['src/index.ts'],
    }),
    'packages/lib/src/index.ts': 'export const lib: string = true\n',
  })
  const before = await readTree(cwd)

  t.after(async () => rm(cwd, { recursive: true, force: true }))

  const diagnostics = checkProject({ kind: 'project', cwd, projectCwd: cwd }, undefined, ts)

  assertDiagnostics(diagnostics)
  assert.equal(hasDiagnostic(diagnostics, 2322, '/root.ts'), true)
  assert.equal(hasDiagnostic(diagnostics, 2322, '/packages/app/src/index.ts'), true)
  assert.equal(hasDiagnostic(diagnostics, 2322, '/packages/lib/src/index.ts'), true)
  assert.deepEqual(await readTree(cwd), before)
})

test('checks a shared TypeScript-resolved reference once', async (t) => {
  const cwd = await createProject({
    'tsconfig.json': JSON.stringify({
      files: [],
      references: [{ path: './packages/left' }, { path: './packages/right' }],
    }),
    'packages/left/tsconfig.json': JSON.stringify({
      compilerOptions: { composite: true },
      files: ['src/index.ts'],
      references: [{ path: '../shared' }],
    }),
    'packages/left/src/index.ts': 'export const left: string = 1\n',
    'packages/right/tsconfig.json': JSON.stringify({
      compilerOptions: { composite: true },
      files: ['src/index.ts'],
      references: [{ path: '../shared' }],
    }),
    'packages/right/src/index.ts': 'export const right: string = 1\n',
    'packages/shared/tsconfig.json': JSON.stringify({
      compilerOptions: { composite: true },
      files: ['src/index.ts'],
    }),
    'packages/shared/src/index.ts': 'export const shared: string = 1\n',
  })
  const checkedPrograms: Array<ReadonlyArray<string>> = []
  const { getPreEmitDiagnostics } = ts
  const typescript = new Proxy(ts, {
    get: (runtime, property, receiver) => {
      if (property === 'getPreEmitDiagnostics') {
        return (...args: Parameters<typeof ts.getPreEmitDiagnostics>) => {
          checkedPrograms.push(args[0].getRootFileNames())

          return getPreEmitDiagnostics(...args)
        }
      }

      return Reflect.get(runtime, property, receiver) as unknown
    },
  })

  t.after(async () => rm(cwd, { recursive: true, force: true }))

  const diagnostics = checkProject({ kind: 'project', cwd, projectCwd: cwd }, undefined, typescript)

  assertDiagnostics(diagnostics)
  assert.equal(checkedPrograms.length, 4)
  assert.equal(
    checkedPrograms.filter((files) =>
      files.some((fileName) => fileName.endsWith('/packages/shared/src/index.ts'))).length,
    1
  )
})

test('keeps project configuration failures as TypeScript diagnostics', async (t) => {
  const cwd = await createProject({
    'tsconfig.json': '{"files":[],"references":[{"path":"./broken"}]}\n',
    'broken/tsconfig.json': JSON.stringify({
      compilerOptions: { composite: true, unknownOption: true },
      files: [],
    }),
  })

  t.after(async () => rm(cwd, { recursive: true, force: true }))

  const diagnostics = checkProject({ kind: 'project', cwd, projectCwd: cwd }, undefined, ts)

  assertDiagnostics(diagnostics)
  assert.equal(hasDiagnostic(diagnostics, 5023), true)
})
