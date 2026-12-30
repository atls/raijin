import assert            from 'node:assert/strict'
import { test }          from 'node:test'

import { Configuration } from '@yarnpkg/core'
import { structUtils }   from '@yarnpkg/core'

import { toPortableCwd } from '@atls/raijin/commands'

import { plugin }        from '../../plugin.js'

test('registers the Astro checker peers for Yarn Plug and Play', async () => {
  const { registerPackageExtensions } = plugin.hooks ?? {}
  assert.ok(registerPackageExtensions)

  const extensions: Record<string, unknown> = {}
  const configuration = Configuration.create(toPortableCwd(process.cwd()))

  await registerPackageExtensions(configuration, (descriptor, extension) => {
    extensions[structUtils.stringifyDescriptor(descriptor)] = extension
  })

  assert.deepEqual(extensions, {
    'astro@*': {
      peerDependencies: { '@astrojs/check': '*', typescript: '*' },
      peerDependenciesMeta: {
        '@astrojs/check': { optional: true },
        typescript: { optional: true },
      },
    },
    '@astrojs/language-server@2.17.5': { peerDependencies: { typescript: '*' } },
  })
})
