import type { Hooks }    from '@yarnpkg/core'

import { Configuration } from '@yarnpkg/core'
import { structUtils }   from '@yarnpkg/core'

import { toPortableCwd } from '@atls/raijin/commands'

type Register = NonNullable<Hooks['registerPackageExtensions']>
type Extension = Parameters<Parameters<Register>[1]>[1]

export const collectExtensions = async (register: Register) => {
  const configuration = Configuration.create(toPortableCwd(process.cwd()))
  const extensions = new Map<string, Extension>()

  await register(configuration, (descriptor, extension) => {
    extensions.set(structUtils.stringifyDescriptor(descriptor), extension)
  })

  return extensions
}
