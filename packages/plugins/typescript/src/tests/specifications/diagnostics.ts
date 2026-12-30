import type { ts as TypeScriptRuntime } from '@atls/raijin/typescript'

import assert                           from 'node:assert/strict'

export const assertDiagnostics: (
  diagnostics: ReadonlyArray<TypeScriptRuntime.Diagnostic> | undefined
) => asserts diagnostics is ReadonlyArray<TypeScriptRuntime.Diagnostic> = (diagnostics) => {
  assert.ok(diagnostics)
}

export const hasDiagnostic = (
  diagnostics: ReadonlyArray<TypeScriptRuntime.Diagnostic>,
  code: number,
  fileSuffix?: string
): boolean =>
  diagnostics.some(
    (diagnostic) =>
      diagnostic.code === code &&
      (fileSuffix === undefined || diagnostic.file?.fileName.endsWith(fileSuffix) === true)
  )
