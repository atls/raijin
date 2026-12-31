import assert                 from 'node:assert/strict'
import { test }               from 'node:test'

import { ppath }              from '@yarnpkg/fslib'

import { createCommandInput } from '@atls/raijin/commands'

import { createProject }      from '../../tests/containers/project.js'
import { workspaces }         from '../../tests/fixtures/project.js'
import { selectTargetGroups } from '../selection.js'

test('groups each directory and file with its containing Yarn workspace', async (t) => {
  const { project } = await createProject(t, workspaces)
  const input = createCommandInput({
    cwd: project.cwd,
    source: 'explicit',
    targets: ['packages', 'packages/app', 'packages/lib/source.ts'],
  })

  const groups = await selectTargetGroups(project, input)

  assert.deepEqual(
    groups.map(({ workspace, directories, files }) => ({
      cwd: ppath.relative(project.cwd, workspace.cwd),
      directories: directories.targets.map(({ request }) => request),
      files: files.targets.map(({ request }) => request),
    })),
    [
      { cwd: '', directories: ['packages'], files: [] },
      { cwd: 'packages/app', directories: ['packages/app'], files: [] },
      { cwd: 'packages/lib', directories: [], files: ['packages/lib/source.ts'] },
    ]
  )
})

test('rejects a target outside the active Yarn project', async (t) => {
  const { project } = await createProject(t, workspaces)

  await assert.rejects(
    selectTargetGroups(
      project,
      createCommandInput({ cwd: project.cwd, source: 'explicit', targets: ['../project-copy'] })
    ),
    /Check target is outside the active Yarn project/
  )
})
