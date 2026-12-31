import assert                             from 'node:assert/strict'
import { test }                           from 'node:test'

import { registerAstroPackageExtensions } from '../astro.js'
import { collectExtensions }              from './containers/extensions.js'

test('keeps the checker and TypeScript optional for Astro applications', async () => {
  const extensions = await collectExtensions(registerAstroPackageExtensions)
  const astro = extensions.get('astro@*')

  assert.deepEqual(astro?.peerDependencies, { '@astrojs/check': '*', typescript: '*' })
  for (const peer of ['@astrojs/check', 'typescript']) {
    assert.equal(astro.peerDependenciesMeta?.[peer]?.optional, true)
  }
})

test('provides TypeScript only to the affected Astro language server version', async () => {
  const extensions = await collectExtensions(registerAstroPackageExtensions)
  const server = '@astrojs/language-server@2.17.5'

  assert.deepEqual(
    [...extensions.keys()].filter((name) => name.startsWith('@astrojs/language-server@')),
    [server]
  )
  assert.deepEqual(extensions.get(server)?.peerDependencies, { typescript: '*' })
})
