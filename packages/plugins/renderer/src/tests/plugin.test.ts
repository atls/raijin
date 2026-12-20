import type { Configuration } from '@yarnpkg/core'

import assert                 from 'node:assert/strict'
import test                   from 'node:test'

import { structUtils }        from '@yarnpkg/core'

import { plugin }             from '../plugin.js'

test('registers the missing Next peer for the affected eslint-config-next release', async () => {
  const extensions: Array<{ descriptor: string; next: string | undefined }> = []

  await plugin.hooks?.registerPackageExtensions?.({} as Configuration, (descriptor, extension) => {
    extensions.push({
      descriptor: structUtils.stringifyDescriptor(descriptor),
      next: extension.peerDependencies?.next,
    })
  })

  assert.deepEqual(extensions, [{ descriptor: 'eslint-config-next@16.3.6', next: '*' }])
})

test('registers Astro routes only under renderer', () => {
  const routes = plugin.commands?.flatMap((command) => command.paths ?? []) ?? []

  assert.ok(routes.every(([name]) => name !== 'astro'))
  assert.deepEqual(
    routes
      .filter(([name, framework]) => name === 'renderer' && framework === 'astro')
      .map((path) => path.join(' '))
      .sort(),
    [
      'renderer astro build',
      'renderer astro check',
      'renderer astro dev',
      'renderer astro preview',
      'renderer astro sync',
    ]
  )
})
