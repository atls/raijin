import assert             from 'node:assert/strict'
import { PassThrough }    from 'node:stream'
import { text }           from 'node:stream/consumers'
import { test }           from 'node:test'

import { runCheckStages } from '../policy.js'

for (const failure of ['exit code', 'exception'] as const) {
  test(`continues the current stage and later stages after a task failure by ${failure}`, async () => {
    const stdout = new PassThrough()
    const stderr = new PassThrough()
    const first = async () => {
      stdout.write('first\n')
      if (failure === 'exception') throw new Error('provider failed')
      return 2
    }
    const second = async () => {
      stdout.write('second\n')
      return 0
    }

    const exitCode = await runCheckStages(
      [
        { name: 'Source', tasks: [first, second] },
        { name: 'Next', tasks: [second] },
      ],
      stdout,
      stderr
    )

    assert.equal(exitCode, 1)
    assert.equal(await text(stdout.end()), 'Source\nfirst\nsecond\nNext\nsecond\n')
    assert.equal(
      await text(stderr.end()),
      failure === 'exception' ? 'Source: provider failed\n' : ''
    )
  })
}
