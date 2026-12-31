import assert                from 'node:assert/strict'
import { join }              from 'node:path'
import { describe }          from 'node:test'
import { test }              from 'node:test'

import { ts }                from '@atls/raijin/typescript'

import { checkProject }      from '../project.js'
import { createProject }     from './containers/project.js'
import { assertDiagnostics } from './specifications/diagnostics.js'
import { hasDiagnostic }     from './specifications/diagnostics.js'

describe('root project discovery', () => {
  test('checks the root config when invoked from the project root', async (t) => {
    const { cwd, snapshot } = await createProject(t, {
      'tsconfig.json': '{"files":["src/index.ts"]}\n',
      'src/index.ts': 'export const value = true\n',
    })
    const before = await snapshot()

    const diagnostics = checkProject({ kind: 'project', cwd, projectCwd: cwd }, undefined, ts)

    assertDiagnostics(diagnostics)
    assert.deepEqual(diagnostics, [])
    assert.deepEqual(await snapshot(), before)
  })

  test('finds an internal root config from a nested invocation', async (t) => {
    const { cwd } = await createProject(t, {
      'tsconfig.json': '{"files":["packages/app/src/index.ts"]}\n',
      'packages/app/src/index.ts': 'export const value = true\n',
    })
    const nestedCwd = join(cwd, 'packages/app/src')

    const diagnostics = checkProject(
      { kind: 'project', cwd: nestedCwd, projectCwd: cwd },
      undefined,
      ts
    )

    assertDiagnostics(diagnostics)
    assert.deepEqual(diagnostics, [])
  })

  test('does not accept a config above the active project root', async (t) => {
    const { cwd: parentCwd } = await createProject(t, {
      'tsconfig.json': '{"files":["parent.ts"]}\n',
      'parent.ts': 'export const parentValue = true\n',
      'project/package.json': '{"type":"module"}\n',
      'project/index.ts': 'export const projectValue = true\n',
    })
    const projectCwd = join(parentCwd, 'project')
    const checkedFiles: Array<string> = []
    const { fileExists } = ts.sys

    t.mock.method(ts.sys, 'fileExists', (fileName: string) => {
      checkedFiles.push(ts.sys.resolvePath(fileName))

      return fileExists(fileName)
    })

    assert.equal(
      checkProject({ kind: 'project', cwd: projectCwd, projectCwd }, undefined, ts),
      undefined
    )
    assert.deepEqual(checkedFiles, [ts.sys.resolvePath(join(projectCwd, 'tsconfig.json'))])
  })
})

test('preserves TypeScript root ambiguity for a dist export without configured rootDir', async (t) => {
  const { cwd, snapshot } = await createProject(t, {
    'package.json': JSON.stringify({
      name: 'raijin-typecheck-project',
      type: 'module',
      exports: { '.': './dist/index.js' },
    }),
    'tsconfig.json': JSON.stringify({
      compilerOptions: { module: 'NodeNext', moduleResolution: 'NodeNext', outDir: 'dist' },
      include: ['src/**/*.ts'],
    }),
    'src/index.ts': 'export const value = true\n',
    'src/consumer.ts':
      "import { value } from 'raijin-typecheck-project'\nexport const result: boolean = value\n",
  })
  const before = await snapshot()

  const diagnostics = checkProject({ kind: 'project', cwd, projectCwd: cwd }, undefined, ts)

  assertDiagnostics(diagnostics)
  assert.equal(hasDiagnostic(diagnostics, 2209), true)
  assert.deepEqual(await snapshot(), before)
})

test('preserves TypeScript root ambiguity for mixed source and tooling file checks', async (t) => {
  const { cwd, snapshot } = await createProject(t, {
    'package.json': JSON.stringify({
      name: 'raijin-typecheck-project',
      type: 'module',
      exports: { '.': './dist/index.js' },
    }),
    'tsconfig.json': JSON.stringify({
      compilerOptions: { module: 'NodeNext', moduleResolution: 'NodeNext', outDir: 'dist' },
      include: ['src/**/*.ts', 'vite.config.ts'],
    }),
    'vite.config.ts': "export const mode = 'development'\n",
    'src/index.ts': 'export const value = true\n',
    'src/sub/consumer.ts':
      "import { value } from 'raijin-typecheck-project'\nexport const result: boolean = value\n",
    'src/unselected.ts': 'export const unrelated: string = 1\n',
  })
  const before = await snapshot()

  const fullDiagnostics = checkProject({ kind: 'project', cwd, projectCwd: cwd }, undefined, ts)
  const selectedDiagnostics = checkProject(
    { kind: 'files', cwd, projectCwd: cwd, files: [join(cwd, 'src/sub/consumer.ts')] },
    undefined,
    ts
  )

  assertDiagnostics(fullDiagnostics)
  assertDiagnostics(selectedDiagnostics)
  assert.equal(hasDiagnostic(fullDiagnostics, 2322, '/src/unselected.ts'), true)
  assert.equal(hasDiagnostic(fullDiagnostics, 2209), true)
  assert.equal(hasDiagnostic(selectedDiagnostics, 2209), true)
  assert.equal(hasDiagnostic(selectedDiagnostics, 2322, '/src/unselected.ts'), false)
  assert.deepEqual(await snapshot(), before)
})

test('preserves native extends, include, exclude, and compiler options', async (t) => {
  const { cwd } = await createProject(t, {
    'configs/base.json': JSON.stringify({
      compilerOptions: { noUnusedLocals: true, strict: true },
    }),
    'tsconfig.json': JSON.stringify({
      extends: './configs/base.json',
      include: ['src/**/*.ts'],
      exclude: ['src/excluded.ts'],
    }),
    'src/included.ts': 'const unused = true\nexport const included: string = 1\n',
    'src/excluded.ts': 'export const excluded = missing.value\n',
  })

  const diagnostics = checkProject({ kind: 'project', cwd, projectCwd: cwd }, undefined, ts)

  assertDiagnostics(diagnostics)
  assert.equal(hasDiagnostic(diagnostics, 2322, '/src/included.ts'), true)
  assert.equal(hasDiagnostic(diagnostics, 6133, '/src/included.ts'), true)
  assert.equal(
    diagnostics.some(({ file }) => file?.fileName.endsWith('/src/excluded.ts')),
    false
  )
})

test('checks exact roots with project options but without project selection or references', async (t) => {
  const { cwd, snapshot } = await createProject(t, {
    'tsconfig.json': JSON.stringify({
      compilerOptions: { noUnusedLocals: true, strict: true },
      include: ['src/included.ts'],
      exclude: ['src/selected.ts'],
      references: [{ path: './packages/lib' }],
    }),
    'src/included.ts': 'export const included: MissingType = true\n',
    'src/selected.ts':
      "import { dependency } from './dependency.js'\n\nconst unused = true\nexport const selected: string = dependency\n",
    'src/dependency.ts': "export const dependency: number = 'dependency'\n",
    'packages/lib/tsconfig.json': JSON.stringify({
      compilerOptions: { composite: true },
      files: ['src/index.ts'],
    }),
    'packages/lib/src/index.ts': 'export const lib: string = 1\n',
  })
  const before = await snapshot()
  const selected = join(cwd, 'src/selected.ts')

  const diagnostics = checkProject(
    { kind: 'files', cwd, projectCwd: cwd, files: [selected] },
    undefined,
    ts
  )

  assertDiagnostics(diagnostics)
  assert.equal(hasDiagnostic(diagnostics, 6133, '/src/selected.ts'), true)
  assert.equal(hasDiagnostic(diagnostics, 2322, '/src/selected.ts'), true)
  assert.equal(hasDiagnostic(diagnostics, 2322, '/src/dependency.ts'), true)
  assert.equal(
    diagnostics.some(({ file }) => file?.fileName.endsWith('/src/included.ts')),
    false
  )
  assert.equal(
    diagnostics.some(({ file }) => file?.fileName.endsWith('/packages/lib/src/index.ts')),
    false
  )
  assert.deepEqual(await snapshot(), before)
})

test('includes additional files, configured project roots, and references in project mode', async (t) => {
  const { cwd } = await createProject(t, {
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
