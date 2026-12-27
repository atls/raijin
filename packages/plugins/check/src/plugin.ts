import type { Hooks }               from '@yarnpkg/core'
import type { Plugin }              from '@yarnpkg/core'

import { structUtils }              from '@yarnpkg/core'

import { defineCommandInvocations } from '@atls/raijin/commands'

import { CheckCommand }             from './command.js'

export const plugin: Plugin<Hooks> = {
  commands: defineCommandInvocations({ workspace: [CheckCommand] }),
  hooks: {
    registerPackageExtensions: async (_configuration, registerPackageExtension) => {
      registerPackageExtension(structUtils.parseDescriptor('astro@*', true), {
        peerDependencies: { '@astrojs/check': '*', typescript: '*' },
        peerDependenciesMeta: {
          '@astrojs/check': { optional: true },
          typescript: { optional: true },
        },
      })
      registerPackageExtension(
        structUtils.parseDescriptor('@astrojs/language-server@2.17.5', true),
        { peerDependencies: { typescript: '*' } }
      )
    },
  },
}
