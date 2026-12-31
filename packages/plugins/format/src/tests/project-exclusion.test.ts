import assert                     from 'node:assert/strict'
import { readFile }               from 'node:fs/promises'
import { join }                   from 'node:path'
import { sep }                    from 'node:path'
import { test }                   from 'node:test'

import { createCommandInput }     from '@atls/raijin/commands'
import { toPortableCwd }          from '@atls/raijin/commands'

import { formatProjectSources }   from '../project.js'
import { createExclusionProject } from './containers/exclusion.js'

test('formats sibling files and leaves excluded descendants untouched', async (t) => {
  const unformatted = 'export const value={foo:1}\n'
  const { cwd, excludedDirectory, excludedFile, siblingFile } = await createExclusionProject(
    t,
    unformatted
  )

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
