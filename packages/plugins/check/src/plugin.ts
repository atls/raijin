import type { Hooks }                     from '@yarnpkg/core'
import type { Plugin }                    from '@yarnpkg/core'

import { defineCommandInvocations }       from '@atls/raijin/commands'

import { CheckCommand }                   from './command.js'
import { registerAstroPackageExtensions } from './compatibility/astro.js'

export const plugin: Plugin<Hooks> = {
  commands: defineCommandInvocations({ workspace: [CheckCommand] }),
  hooks: {
    registerPackageExtensions: registerAstroPackageExtensions,
  },
}
