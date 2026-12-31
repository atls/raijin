import assert                   from 'node:assert/strict'
import { join }                 from 'node:path'
import { PassThrough }          from 'node:stream'
import { text }                 from 'node:stream/consumers'
import { test }                 from 'node:test'

import { createTypecheckStage } from '../stage.js'
import { createProject }        from './containers/project.js'
import { sharedReferenceFiles } from './fixtures/project-references.js'

test('reports the shared reference once across independently selected projects', async (t) => {
  const { cwd } = await createProject(t, sharedReferenceFiles)
  const typecheckScopes = ['left', 'right'].map((name) => ({
    kind: 'project' as const,
    cwd: join(cwd, 'packages', name),
    config: join(cwd, 'packages', name, 'tsconfig.json'),
    manifestPolicySources: [{ cwd }],
  }))
  const stdout = new PassThrough()
  const stderr = new PassThrough()
  const stage = createTypecheckStage({ projectCwd: cwd, typecheckScopes }, { stdout, stderr })

  assert.equal(stage.tasks.length, 2)
  for await (const run of stage.tasks) assert.equal(await run(), 1)

  const output = await text(stdout.end())
  assert.equal(await text(stderr.end()), '')
  assert.equal(output.match(/TS2322/gu)?.length, 3, output)
  assert.equal(output.match(/packages[/\\]shared[/\\]src[/\\]index.ts/gu)?.length, 1, output)
})
