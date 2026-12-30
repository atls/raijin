import type { CommandInput } from '@atls/raijin/commands'

export type FormatProjectInput = {
  readonly cwd: string
  readonly targets?: CommandInput
  readonly exclude?: (absolutePath: string) => boolean
  readonly write?: boolean
  readonly pnpIgnorePatterns?: ReadonlyArray<string>
  readonly workspacePackageNames?: ReadonlyArray<string>
}
