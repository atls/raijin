import assert                     from 'node:assert/strict'
import { readFile }               from 'node:fs/promises'
import { sep }                    from 'node:path'
import { test }                   from 'node:test'

import { lintProjectSources }     from '../project.js'
import { createExclusionProject } from './containers/exclusion.js'

const SOURCE = 'console.log("example")\n'

const lintWithExclusion = async (
  { cwd, excludedDirectory }: Awaited<ReturnType<typeof createExclusionProject>>,
  target: string
) =>
  lintProjectSources({
    rootCwd: cwd,
    cwd,
    targets: [target],
    exclude: (path: string) =>
      path === excludedDirectory || path.startsWith(`${excludedDirectory}${sep}`),
    fix: true,
  })

test('lints sibling files and leaves excluded descendants untouched', async (t) => {
  const project = await createExclusionProject(t, SOURCE)
  const result = await lintWithExclusion(project, 'packages')
  assert.equal(result.status, 'completed', JSON.stringify(result))
  assert.deepEqual(
    result.results.map(({ filePath }) => filePath),
    [project.siblingFile]
  )
  assert.deepEqual(
    result.results[0]?.diagnostics.map(({ ruleId }) => ruleId),
    ['no-console']
  )
  assert.equal(await readFile(project.excludedFile, 'utf8'), SOURCE)
  assert.equal(await readFile(project.siblingFile, 'utf8'), 'console.log("example");\n')
})

test('completes successfully when every lint source in the target is excluded', async (t) => {
  const project = await createExclusionProject(t, SOURCE)
  const result = await lintWithExclusion(project, 'packages/group')
  assert.equal(result.status, 'completed', JSON.stringify(result))
  assert.deepEqual(result.results, [])
  assert.equal(result.terminal.exitCode, 0)
})

test('reports a missing lint target when exclusions are active', async (t) => {
  const project = await createExclusionProject(t, SOURCE)
  const result = await lintWithExclusion(project, 'missing.ts')
  assert.equal(result.status, 'provider-failed')
  assert.match(result.failure.message, /No files matching/u)
})
