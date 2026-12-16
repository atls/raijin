import assert                   from 'node:assert/strict'
import fs                       from 'node:fs/promises'
import { mkdir }                from 'node:fs/promises'
import { mkdtemp }              from 'node:fs/promises'
import { rm }                   from 'node:fs/promises'
import { writeFile }            from 'node:fs/promises'
import { symlink }              from 'node:fs/promises'
import { tmpdir }               from 'node:os'
import { resolve }              from 'node:path'
import { join }                 from 'node:path'
import { test }                 from 'node:test'

import { createCommandInput }   from '@atls/raijin/commands'
import { toPortableCwd }        from '@atls/raijin/commands'

import { discoverProjectTests } from '../index.js'

const createProject = async () => {
  const rootCwd = await mkdtemp(join(tmpdir(), 'raijin-test-discovery-'))
  const cwd = join(rootCwd, 'packages', 'tools')

  await mkdir(join(cwd, 'src', 'integration'), { recursive: true })
  await writeFile(join(cwd, 'package.json'), '{"type":"module"}\n')
  await writeFile(join(cwd, 'src', 'unit.test.ts'), '')
  await writeFile(join(cwd, 'src', 'integration', 'api.test.ts'), '')

  return { cwd, rootCwd }
}

const createInput = (cwd: string, targets: Array<string> = []) =>
  createCommandInput({
    cwd: toPortableCwd(cwd),
    source: targets.length > 0 ? 'explicit' : 'generated',
    targets,
  })

test('discovers files allowed by each scenario', async (context) => {
  const { cwd, rootCwd } = await createProject()

  context.after(async () => rm(rootCwd, { force: true, recursive: true }))

  const sibling = join(rootCwd, 'packages', 'sibling')

  await mkdir(join(sibling, 'src', 'integration'), { recursive: true })
  await writeFile(join(sibling, 'package.json'), '{"type":"module"}\n')
  await writeFile(join(sibling, 'src', 'unit.test.ts'), '')
  await writeFile(join(sibling, 'src', 'integration', 'api.test.ts'), '')

  assert.deepEqual(
    (
      await discoverProjectTests({ cwd, input: createInput(cwd), rootCwd, scenario: 'general' })
    ).sort(),
    [join(cwd, 'src', 'integration', 'api.test.ts'), join(cwd, 'src', 'unit.test.ts')]
  )
  assert.deepEqual(
    await discoverProjectTests({ cwd, input: createInput(cwd), rootCwd, scenario: 'unit' }),
    [join(cwd, 'src', 'unit.test.ts')]
  )
  assert.deepEqual(
    await discoverProjectTests({ cwd, input: createInput(cwd), rootCwd, scenario: 'integration' }),
    [join(cwd, 'src', 'integration', 'api.test.ts')]
  )
})

test('preserves root-relative targets', async (context) => {
  const { cwd, rootCwd } = await createProject()

  context.after(async () => rm(rootCwd, { force: true, recursive: true }))

  assert.deepEqual(
    await discoverProjectTests({
      cwd,
      input: createInput(cwd, ['packages/tools/src/unit.test.ts']),
      rootCwd,
      scenario: 'unit',
    }),
    [join(cwd, 'src', 'unit.test.ts')]
  )
})

test('explicit files keep unit and integration scenarios separate', async (context) => {
  const { cwd, rootCwd } = await createProject()

  context.after(async () => rm(rootCwd, { force: true, recursive: true }))

  assert.deepEqual(
    await discoverProjectTests({
      cwd,
      input: createInput(cwd, ['src/integration/api.test.ts', 'src/unit.test.ts']),
      rootCwd,
      scenario: 'unit',
    }),
    [join(cwd, 'src', 'unit.test.ts')]
  )
  assert.deepEqual(
    await discoverProjectTests({
      cwd,
      input: createInput(cwd, ['src/integration/api.test.ts', 'src/unit.test.ts']),
      rootCwd,
      scenario: 'integration',
    }),
    [join(cwd, 'src', 'integration', 'api.test.ts')]
  )
})

test('applies project test ignore patterns', async (context) => {
  const { cwd, rootCwd } = await createProject()

  context.after(async () => rm(rootCwd, { force: true, recursive: true }))
  await writeFile(
    join(cwd, 'package.json'),
    '{"type":"module","testIgnorePatterns":["src/unit.test.ts"]}\n'
  )

  assert.deepEqual(
    await discoverProjectTests({ cwd, input: createInput(cwd), rootCwd, scenario: 'unit' }),
    []
  )
})

test('preserves the explicit missing target failure', async (context) => {
  const { cwd, rootCwd } = await createProject()

  context.after(async () => rm(rootCwd, { force: true, recursive: true }))

  await assert.rejects(
    discoverProjectTests({
      cwd,
      input: createInput(cwd, ['src/missing.test.ts']),
      rootCwd,
      scenario: 'unit',
    }),
    new Error('Test target does not exist: src/missing.test.ts')
  )
})

test('preserves manifest read failures before target discovery', async (context) => {
  const { cwd, rootCwd } = await createProject()

  context.after(async () => rm(rootCwd, { force: true, recursive: true }))
  await rm(join(cwd, 'package.json'))

  await assert.rejects(
    discoverProjectTests({
      cwd,
      input: createInput(cwd, ['src/missing.test.ts']),
      rootCwd,
      scenario: 'unit',
    }),
    { code: 'ENOENT', path: join(cwd, 'package.json') }
  )
})

test('preserves manifest parse failures before target discovery', async (context) => {
  const { cwd, rootCwd } = await createProject()

  context.after(async () => rm(rootCwd, { force: true, recursive: true }))
  await writeFile(join(cwd, 'package.json'), '{')

  await assert.rejects(
    discoverProjectTests({
      cwd,
      input: createInput(cwd, ['src/missing.test.ts']),
      rootCwd,
      scenario: 'unit',
    }),
    SyntaxError
  )
})

test('keeps test discovery inside the project across selectors', async (t) => {
  const { rootCwd, cwd } = await createProject()
  t.after(async () => rm(rootCwd, { force: true, recursive: true }))
  await writeFile(join(rootCwd, 'package.json'), '{}')
  await writeFile(join(rootCwd, '.gitignore'), 'ordinary/\n')
  await mkdir(join(rootCwd, '.git'))
  await mkdir(join(cwd, '.git'))
  for await (const folder of ['ordinary', 'nested', 'linked']) {
    await mkdir(join(rootCwd, folder, '.hidden/integration'), { recursive: true })
    await writeFile(join(rootCwd, folder, '.hidden/integration/api.test.ts'), '')
  }
  await mkdir(join(rootCwd, 'nested/.git'))
  await writeFile(join(rootCwd, 'linked/.git'), 'gitdir: ../.git/worktrees/linked\n')

  const select = async (targets: Array<string>, from = rootCwd) =>
    discoverProjectTests({
      cwd: rootCwd,
      rootCwd,
      workspaceCwds: [cwd],
      input: createInput(from, targets),
      scenario: 'integration',
    })
  const expected = [
    join(rootCwd, 'ordinary/.hidden/integration/api.test.ts'),
    join(cwd, 'src/integration/api.test.ts'),
  ]
  for await (const targets of [[], ['api'], ['**/integration/api.test.ts'], ['.']]) {
    assert.deepEqual((await select(targets)).sort(), expected)
  }
  for await (const folder of ['nested', 'linked']) {
    assert.deepEqual(await select([folder]), [])
    assert.deepEqual(await select([`${folder}/.hidden/integration/api.test.ts`]), [])
    assert.deepEqual(await select([`${folder}/.hidden/integration/*.test.ts`]), [])
    assert.deepEqual(await select([], join(rootCwd, folder)), [])
  }
})

test('prunes ignored directories while preserving directory and file negations', async (t) => {
  const { rootCwd, cwd } = await createProject()
  t.after(async () => rm(rootCwd, { force: true, recursive: true }))
  const ignored = join(cwd, 'copies/drop')
  const kept = join(cwd, 'copies/keep')
  for await (const directory of [ignored, kept]) {
    await mkdir(join(directory, 'integration'), { recursive: true })
    await writeFile(join(directory, 'integration/a.test.ts'), '')
    await writeFile(join(directory, 'integration/b.test.ts'), '')
  }
  await writeFile(
    join(cwd, 'package.json'),
    JSON.stringify({
      testIgnorePatterns: [
        '/copies/*',
        '!/copies/keep/',
        '*.test.ts',
        '!/copies/keep/integration/a.test.ts',
        '!/copies/drop/integration/b.test.ts',
      ],
    })
  )
  const reads = t.mock.method(fs, 'readdir')
  for await (const targets of [[], ['copies'], ['copies/*/integration/*.test.ts'], ['a']]) {
    assert.deepEqual(
      await discoverProjectTests({
        cwd,
        rootCwd,
        input: createInput(cwd, targets),
        scenario: 'integration',
      }),
      [join(kept, 'integration/a.test.ts')]
    )
  }
  const visited = reads.mock.calls.map(({ arguments: [path] }) => resolve(String(path)))
  assert.ok(visited.includes(kept))
  assert.ok(visited.every((path) => !path.startsWith(ignored)))
})

test('resolves workspace targets locally first and applies root ignores to root results', async (t) => {
  const { rootCwd, cwd } = await createProject()
  t.after(async () => rm(rootCwd, { force: true, recursive: true }))
  await mkdir(join(rootCwd, 'src/integration'), { recursive: true })
  await writeFile(
    join(rootCwd, 'package.json'),
    JSON.stringify({ testIgnorePatterns: ['/src/integration/skip.test.ts'] })
  )
  for await (const name of ['api', 'root', 'skip']) {
    await writeFile(join(rootCwd, 'src/integration', `${name}.test.ts`), '')
  }
  const select = async (target: string) =>
    discoverProjectTests({
      cwd,
      rootCwd,
      input: createInput(cwd, [target]),
      scenario: 'integration',
    })
  for await (const name of ['api', 'root', 'skip']) {
    const expected =
      name === 'skip'
        ? []
        : [join(name === 'api' ? cwd : rootCwd, 'src/integration', `${name}.test.ts`)]
    assert.deepEqual(await select(`src/integration/${name}.test.ts`), expected)
    assert.deepEqual(await select(`src/integration/${name}*.test.ts`), expected)
  }
})

test('skips directory aliases into another repository and targets outside the project', async (t) => {
  const { rootCwd, cwd } = await createProject()
  t.after(async () => rm(rootCwd, { force: true, recursive: true }))
  const other = join(rootCwd, 'other')
  await mkdir(join(other, '.git'), { recursive: true })
  await mkdir(join(other, 'integration'))
  await writeFile(join(other, 'integration/api.test.ts'), '')
  await symlink(join(other, 'integration'), join(cwd, 'integration'), 'junction')
  for await (const targets of [
    [],
    ['integration/api.test.ts'],
    ['../../other/integration/*.test.ts'],
  ]) {
    const files = await discoverProjectTests({
      rootCwd: cwd,
      cwd,
      input: createInput(cwd, targets),
      scenario: 'integration',
    })
    assert.deepEqual(files, targets.length ? [] : [join(cwd, 'src/integration/api.test.ts')])
  }
})
