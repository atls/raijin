import assert                                 from 'node:assert/strict'
import { mkdir }                              from 'node:fs/promises'
import { mkdtemp }                            from 'node:fs/promises'
import { readFile }                           from 'node:fs/promises'
import { writeFile }                          from 'node:fs/promises'
import { rm }                                 from 'node:fs/promises'
import { tmpdir }                             from 'node:os'
import { join }                               from 'node:path'
import test                                   from 'node:test'
import { setTimeout }                         from 'node:timers/promises'
import { fileURLToPath }                      from 'node:url'

import { ESLint }                             from '../../../../runtime/eslint.js'
import { resolveEslintProject }               from '../project.js'
import { resolveEslintProjectIgnorePatterns } from '../project.js'

test('should use a project config without injecting Raijin defaults', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'raijin-eslint-config-'))
  const configPath = join(cwd, 'eslint.config.mjs')
  const filePath = join(cwd, 'index.ts')
  const configSource = `export default [{ files: ['**/*.ts'], plugins: { 'react-hooks': { rules: {} } }, rules: { 'no-console': 'off' } }]\n`

  await writeFile(
    join(cwd, 'package.json'),
    '{"type":"module","linterIgnorePatterns":["generated/**"]}\n'
  )
  await writeFile(join(cwd, 'tsconfig.json'), '{"files":["index.ts"]}\n')
  await writeFile(configPath, configSource)
  await writeFile(filePath, 'console.log("value")\n')

  const options = await resolveEslintProject({ cwd, eslint: ESLint, rootCwd: cwd })
  const eslint = new ESLint(options)
  const [result] = await eslint.lintFiles([filePath])

  assert.equal(options.baseConfig, undefined)
  assert.equal(options.overrideConfigFile, undefined)
  assert.equal(
    result.messages.some(({ ruleId }) => ruleId === 'no-console'),
    false
  )
  assert.deepEqual(await resolveEslintProjectIgnorePatterns(cwd), ['generated/**'])
  assert.equal(await readFile(configPath, 'utf8'), configSource)
})

test('should use defaults when project config is absent', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'raijin-eslint-defaults-'))
  const filePath = join(cwd, 'index.ts')

  await writeFile(join(cwd, 'package.json'), '{"type":"module"}\n')
  await writeFile(join(cwd, 'tsconfig.json'), '{"files":["index.ts"]}\n')
  await writeFile(filePath, 'console.log("value")\n')

  const options = await resolveEslintProject({ cwd, eslint: ESLint, rootCwd: cwd })
  const eslint = new ESLint(options)
  const [result] = await eslint.lintFiles([filePath])

  assert.equal(options.overrideConfigFile, true)
  assert.equal(
    result.messages.some(({ ruleId }) => ruleId === 'no-console'),
    true
  )
})

test('should check Node API availability against each consumer package', async (context) => {
  const cwd = await mkdtemp(join(tmpdir(), 'raijin-eslint-node-'))
  context.after(async () => rm(cwd, { force: true, recursive: true }))

  const supported = join(cwd, 'packages/supported')
  const older = join(cwd, 'packages/older')
  await mkdir(supported, { recursive: true })
  await mkdir(older, { recursive: true })
  await writeFile(
    join(cwd, 'package.json'),
    JSON.stringify({
      type: 'module',
      workspaces: ['packages/*'],
      engines: { node: '>=24.15.0 <25' },
    })
  )
  await writeFile(
    join(supported, 'package.json'),
    JSON.stringify({ type: 'module', engines: { node: '>=24.8.0' } })
  )
  await writeFile(
    join(older, 'package.json'),
    JSON.stringify({ type: 'module', engines: { node: '>=24.7.0 <24.8.0' } })
  )

  await writeFile(
    join(cwd, 'tsconfig.json'),
    JSON.stringify({ compilerOptions: { allowJs: true }, include: ['**/*.js'] })
  )

  const source = `import { posix } from 'node:path'

export const matches = posix.matchesGlob('src/index.js', 'src/*.js')
`
  const rootFile = join(cwd, 'index.js')
  const supportedFile = join(supported, 'index.js')
  const olderFile = join(older, 'index.js')
  await Promise.all(
    [rootFile, supportedFile, olderFile].map(async (file) => writeFile(file, source))
  )

  const eslint = new ESLint(await resolveEslintProject({ cwd, eslint: ESLint, rootCwd: cwd }))
  const results = await eslint.lintFiles([rootFile, supportedFile, olderFile])
  const rootResult = results.find(({ filePath }) => filePath === rootFile)
  const supportedResult = results.find(({ filePath }) => filePath === supportedFile)
  const olderResult = results.find(({ filePath }) => filePath === olderFile)

  assert.ok(rootResult && supportedResult && olderResult)
  assert.deepEqual(rootResult.messages, [])
  assert.deepEqual(supportedResult.messages, [])
  assert.equal(olderResult.messages.length, 1)
  assert.equal(olderResult.messages[0].ruleId, 'n/no-unsupported-features/node-builtins')
  assert.equal(olderResult.messages[0].severity, 2)
  assert.match(olderResult.messages[0].message, /matchesGlob/u)
})

test('should apply explicitly imported Raijin defaults before project rules', async (t) => {
  const repoRoot = fileURLToPath(new URL('../../../../../../../', import.meta.url))
  const cwd = await mkdtemp(join(repoRoot, '.raijin-eslint-opt-in-'))
  const filePath = join(cwd, 'index.ts')

  t.after(async () => rm(cwd, { recursive: true, force: true }))

  await writeFile(join(cwd, 'package.json'), '{"type":"module"}\n')
  await writeFile(join(cwd, 'tsconfig.json'), '{"files":["index.ts"]}\n')
  await writeFile(
    join(cwd, 'eslint.config.mjs'),
    "import { eslintconfig } from '@atls/raijin/eslint'\nexport default [...eslintconfig, { files: ['**/*.ts'], rules: { 'no-console': 'off' } }]\n"
  )
  await writeFile(filePath, 'console.log("value")\n')

  const eslint = new ESLint(await resolveEslintProject({ cwd, eslint: ESLint, rootCwd: cwd }))
  const [result] = await eslint.lintFiles([filePath])

  assert.equal(
    result.messages.some(({ ruleId }) => ruleId === 'no-console'),
    false
  )
})

test('should preserve the base directory of an ancestor config', async () => {
  const rootCwd = await mkdtemp(join(tmpdir(), 'raijin-eslint-root-config-'))
  const cwd = join(rootCwd, 'packages/app')
  const filePath = join(cwd, 'src/index.ts')

  await mkdir(join(cwd, 'src'), { recursive: true })
  await writeFile(join(rootCwd, 'project-rules.mjs'), `export default { 'no-console': 'off' }\n`)
  await writeFile(
    join(rootCwd, 'eslint.config.mjs'),
    `import rules from './project-rules.mjs'\nexport default [{ files: ['packages/*/src/**/*.ts'], rules }]\n`
  )
  await writeFile(join(rootCwd, 'package.json'), '{"type":"module"}\n')
  await writeFile(join(rootCwd, 'tsconfig.json'), '{"files":[]}\n')
  await writeFile(join(cwd, 'package.json'), '{"type":"module"}\n')
  await writeFile(filePath, 'console.log("value")\n')

  const options = await resolveEslintProject({ cwd, eslint: ESLint, rootCwd })
  const eslint = new ESLint(options)
  const [result] = await eslint.lintFiles([filePath])

  assert.equal(options.cwd, cwd)
  assert.equal(
    result.messages.some(({ ruleId }) => ruleId === 'no-console'),
    false
  )
})

test('should preserve global ignores from an ancestor config', async () => {
  const rootCwd = await mkdtemp(join(tmpdir(), 'raijin-eslint-global-ignore-'))
  const cwd = join(rootCwd, 'packages/app')
  const ignoredPath = join(cwd, 'generated/index.ts')

  await mkdir(join(cwd, 'generated'), { recursive: true })
  await writeFile(
    join(rootCwd, 'eslint.config.mjs'),
    `export default [{ ignores: ['packages/app/generated/**'] }]\n`
  )
  await writeFile(join(rootCwd, 'package.json'), '{"type":"module"}\n')
  await writeFile(join(rootCwd, 'tsconfig.json'), '{"files":[]}\n')
  await writeFile(join(cwd, 'package.json'), '{"type":"module"}\n')
  await writeFile(ignoredPath, 'console.log("ignored")\n')

  const eslint = new ESLint(await resolveEslintProject({ cwd, eslint: ESLint, rootCwd }))

  assert.equal(await eslint.isPathIgnored(ignoredPath), true)
})

test('should reload project config through the ESLint loader', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'raijin-eslint-reload-'))
  const configPath = join(cwd, 'eslint.config.mjs')
  const filePath = join(cwd, 'index.ts')

  await writeFile(join(cwd, 'package.json'), '{"type":"module"}\n')
  await writeFile(join(cwd, 'tsconfig.json'), '{"files":["index.ts"]}\n')
  await writeFile(
    configPath,
    `export default [{ files: ['**/*.ts'], rules: { 'no-console': 'off' } }]\n`
  )
  await writeFile(filePath, 'console.log("value")\n')

  const initial = new ESLint(await resolveEslintProject({ cwd, eslint: ESLint, rootCwd: cwd }))
  const [initialResult] = await initial.lintFiles([filePath])

  await setTimeout(20)
  await writeFile(
    configPath,
    `export default [{ files: ['**/*.ts'], rules: { 'no-console': 'error' } }]\n`
  )

  const reloaded = new ESLint(await resolveEslintProject({ cwd, eslint: ESLint, rootCwd: cwd }))
  const [reloadedResult] = await reloaded.lintFiles([filePath])

  assert.equal(
    initialResult.messages.some(({ ruleId }) => ruleId === 'no-console'),
    false
  )
  assert.equal(
    reloadedResult.messages.some(({ ruleId }) => ruleId === 'no-console'),
    true
  )
})
