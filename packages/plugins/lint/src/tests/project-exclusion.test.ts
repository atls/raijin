import assert                 from 'node:assert/strict'
import { mkdir }              from 'node:fs/promises'
import { mkdtemp }            from 'node:fs/promises'
import { readFile }           from 'node:fs/promises'
import { rm }                 from 'node:fs/promises'
import { writeFile }          from 'node:fs/promises'
import { tmpdir }             from 'node:os'
import { join }               from 'node:path'
import { sep }                from 'node:path'
import { test }               from 'node:test'

import { lintProjectSources } from '../project.js'

test('lints sibling files and leaves excluded descendants untouched', async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), 'raijin-lint-exclusion-'))
  const excludedDirectory = join(cwd, 'packages/group/lib')
  const siblingDirectory = join(cwd, 'packages/lib-shared')
  const excludedFile = join(excludedDirectory, 'index.ts')
  const siblingFile = join(siblingDirectory, 'index.ts')
  const unformatted = 'console.log("example")\n'

  t.after(async () => rm(cwd, { recursive: true, force: true }))

  await mkdir(excludedDirectory, { recursive: true })
  await mkdir(siblingDirectory, { recursive: true })
  await writeFile(join(cwd, 'package.json'), '{"type":"module"}\n')
  await writeFile(
    join(cwd, 'eslint.config.mjs'),
    "export default [{ files: ['**/*.ts'], rules: { semi: ['error', 'always'], 'no-console': 'error' } }]\n"
  )
  await writeFile(excludedFile, unformatted)
  await writeFile(siblingFile, unformatted)

  const input = {
    rootCwd: cwd,
    cwd,
    exclude: (path: string) =>
      path === excludedDirectory || path.startsWith(`${excludedDirectory}${sep}`),
    fix: true,
  }
  const result = await lintProjectSources({ ...input, targets: ['packages'] })

  assert.equal(result.status, 'completed', JSON.stringify(result))
  assert.deepEqual(
    result.results.map(({ filePath }) => filePath),
    [siblingFile]
  )
  assert.deepEqual(
    result.results[0]?.diagnostics.map(({ ruleId }) => ruleId),
    ['no-console']
  )
  assert.equal(await readFile(excludedFile, 'utf8'), unformatted)
  assert.equal(await readFile(siblingFile, 'utf8'), 'console.log("example");\n')

  const empty = await lintProjectSources({ ...input, targets: ['packages/group'] })

  assert.equal(empty.status, 'completed', JSON.stringify(empty))
  assert.deepEqual(empty.results, [])
  assert.equal(empty.terminal.exitCode, 0)

  const missing = await lintProjectSources({ ...input, targets: ['missing.ts'] })

  assert.equal(missing.status, 'provider-failed')
  assert.match(missing.failure.message, /No files matching/u)
})
