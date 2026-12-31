import assert from 'node:assert/strict'

export const assertAstroApplications = (output: string, expected: ReadonlyArray<string>): void => {
  const applications = Array.from(
    output.matchAll(/Astro check \(application scope\): ([^\r\n]+)/gu),
    ([, application]) => application
  ).sort()

  assert.deepEqual(applications, expected, output)
}
