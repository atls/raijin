import assert                   from 'node:assert/strict'
import { mkdir }                from 'node:fs/promises'
import { mkdtemp }              from 'node:fs/promises'
import { readFile }             from 'node:fs/promises'
import { rm }                   from 'node:fs/promises'
import { writeFile }            from 'node:fs/promises'
import { tmpdir }               from 'node:os'
import { join }                 from 'node:path'
import { sep }                  from 'node:path'
import { test }                 from 'node:test'

import { createCommandInput }   from '@atls/raijin/commands'
import { toPortableCwd }        from '@atls/raijin/commands'

import { formatProjectSources } from '../project.js'

test('formats sibling files and leaves excluded descendants untouched', async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), 'raijin-format-exclusion-'))
  const excludedDirectory = join(cwd, 'packages/lib')
  const siblingDirectory = join(cwd, 'packages/lib-shared')
  const excludedFile = join(excludedDirectory, 'index.ts')
  const siblingFile = join(siblingDirectory, 'index.ts')
  const unformatted = 'export const value={foo:1}\n'

  t.after(async () => rm(cwd, { recursive: true, force: true }))

  await mkdir(excludedDirectory, { recursive: true })
  await mkdir(siblingDirectory, { recursive: true })
  await writeFile(join(cwd, 'package.json'), '{}\n')
  await writeFile(excludedFile, unformatted)
  await writeFile(siblingFile, unformatted)

  const result = await formatProjectSources({
    cwd,
    targets: createCommandInput({
      cwd: toPortableCwd(cwd),
      source: 'explicit',
      targets: ['packages'],
    }),
    exclude: (path) => path.startsWith(`${excludedDirectory}${sep}`),
  })

  assert.deepEqual(result.files, [
    { file: join('packages', 'lib-shared', 'index.ts'), status: 'changed' },
  ])
  assert.equal(await readFile(excludedFile, 'utf8'), unformatted)
  assert.equal(await readFile(siblingFile, 'utf8'), 'export const value = { foo: 1 }\n')
})
