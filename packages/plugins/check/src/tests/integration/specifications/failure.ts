import assert from 'node:assert/strict'

export const failedOutput = async (run: Promise<{ stdout: string; stderr: string }>) => {
  let output: { stdout: string; stderr: string } | undefined

  await assert.rejects(run, (error: unknown) => {
    assert.ok(error instanceof Error)
    assert.equal(Reflect.get(error, 'code'), 1)
    output = {
      stdout: String(Reflect.get(error, 'stdout')),
      stderr: String(Reflect.get(error, 'stderr')),
    }

    return true
  })

  assert.ok(output)

  return output
}
