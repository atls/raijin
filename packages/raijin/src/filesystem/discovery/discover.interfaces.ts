import type { PortablePath } from '@yarnpkg/fslib'

export interface FileDiscoveryOptions {
  readonly cwd: PortablePath
  readonly patterns: ReadonlyArray<string>
  readonly ignore?: ReadonlyArray<string>
  readonly shouldTraverse?: (directory: string) => Promise<boolean>
  readonly dot?: boolean
}

export type FileDiscovery = (options: FileDiscoveryOptions) => Promise<Array<PortablePath>>
