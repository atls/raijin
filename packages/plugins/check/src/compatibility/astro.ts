import type { Hooks }  from '@yarnpkg/core'

import { structUtils } from '@yarnpkg/core'

export const registerAstroPackageExtensions: NonNullable<
  Hooks['registerPackageExtensions']
> = async (_configuration, registerPackageExtension) => {
  registerPackageExtension(structUtils.parseDescriptor('astro@*', true), {
    peerDependencies: { '@astrojs/check': '*', typescript: '*' },
    peerDependenciesMeta: {
      '@astrojs/check': { optional: true },
      typescript: { optional: true },
    },
  })
  registerPackageExtension(structUtils.parseDescriptor('@astrojs/language-server@2.17.5', true), {
    peerDependencies: { typescript: '*' },
  })
}
