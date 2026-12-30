import type { ts as TypeScriptRuntime } from '@atls/raijin/typescript'

import type { TypecheckInput }          from './interfaces/input.js'

import { isAbsolute }                   from 'node:path'
import { relative }                     from 'node:path'
import { sep }                          from 'node:path'

const PROJECT_CONFIG = 'tsconfig.json'

export const resolveConfigPath = (config: string, typescript: typeof TypeScriptRuntime): string =>
  typescript.sys.realpath?.(config) ?? typescript.sys.resolvePath(config)

const includeAdditionalFiles = (
  commandLine: TypeScriptRuntime.ParsedCommandLine,
  files: ReadonlyArray<string>,
  typescript: typeof TypeScriptRuntime
): TypeScriptRuntime.ParsedCommandLine => {
  const fileNames = new Set(commandLine.fileNames)

  for (const file of files) {
    fileNames.add(typescript.sys.resolvePath(file))
  }

  return { ...commandLine, fileNames: [...fileNames] }
}

const createDiagnosticsProgram = (
  commandLine: TypeScriptRuntime.ParsedCommandLine,
  typecheckSkipLibCheck: boolean | undefined,
  typescript: typeof TypeScriptRuntime,
  files?: ReadonlyArray<string>,
  exclude?: (file: string) => boolean
): TypeScriptRuntime.Program => {
  const options: TypeScriptRuntime.CompilerOptions = {
    ...commandLine.options,
    ...(typecheckSkipLibCheck === undefined ? {} : { skipLibCheck: typecheckSkipLibCheck }),
    noEmit: true,
  }
  const host = Object.assign(typescript.createCompilerHost(options), {
    useSourceOfProjectReferenceRedirect: (): true => true,
  })

  return typescript.createProgram({
    rootNames: (files ?? commandLine.fileNames).filter((file) => !exclude?.(file)),
    options,
    host,
    configFileParsingDiagnostics: commandLine.errors,
    ...(files === undefined ? { projectReferences: commandLine.projectReferences } : {}),
  })
}

const checkResolvedReferences = (
  rootProgram: TypeScriptRuntime.Program,
  typecheckSkipLibCheck: boolean | undefined,
  typescript: typeof TypeScriptRuntime,
  exclude?: (file: string) => boolean,
  skipReference?: (configPath: string) => boolean
): ReadonlyArray<TypeScriptRuntime.Diagnostic> => {
  const diagnostics: Array<TypeScriptRuntime.Diagnostic> = []
  const checkedProjectPaths = new Set<string>()

  const checkReferences = (
    references: ReadonlyArray<TypeScriptRuntime.ResolvedProjectReference | undefined> | undefined
  ): void => {
    references?.forEach((reference) => {
      if (
        !reference ||
        checkedProjectPaths.has(reference.sourceFile.fileName) ||
        exclude?.(reference.sourceFile.fileName) ||
        skipReference?.(resolveConfigPath(reference.sourceFile.fileName, typescript))
      ) {
        return
      }

      checkedProjectPaths.add(reference.sourceFile.fileName)

      const program = createDiagnosticsProgram(
        reference.commandLine,
        typecheckSkipLibCheck,
        typescript,
        undefined,
        exclude
      )

      diagnostics.push(...typescript.getPreEmitDiagnostics(program))
      checkReferences(reference.references)
    })
  }

  checkReferences(rootProgram.getResolvedProjectReferences())

  return diagnostics
}

export const findProjectConfig = (
  cwd: string,
  projectCwd: string,
  typescript: typeof TypeScriptRuntime
): string | undefined => {
  const resolvedProjectCwd = typescript.sys.resolvePath(projectCwd)

  return typescript.findConfigFile(
    cwd,
    (fileName) => {
      const relativeFileName = relative(resolvedProjectCwd, typescript.sys.resolvePath(fileName))

      return (
        relativeFileName !== '..' &&
        !relativeFileName.startsWith(`..${sep}`) &&
        !isAbsolute(relativeFileName) &&
        typescript.sys.fileExists(fileName)
      )
    },
    PROJECT_CONFIG
  )
}

export const checkProject = (
  input: TypecheckInput,
  typecheckSkipLibCheck: boolean | undefined,
  typescript: typeof TypeScriptRuntime
): ReadonlyArray<TypeScriptRuntime.Diagnostic> | undefined => {
  const rootConfigFileName = findProjectConfig(input.cwd, input.projectCwd, typescript)

  if (!rootConfigFileName) {
    return undefined
  }

  const parseDiagnostics: Array<TypeScriptRuntime.Diagnostic> = []
  const rootCommandLine = typescript.getParsedCommandLineOfConfigFile(
    rootConfigFileName,
    undefined,
    {
      ...typescript.sys,
      onUnRecoverableConfigFileDiagnostic: (diagnostic) => {
        parseDiagnostics.push(diagnostic)
      },
    }
  )

  if (!rootCommandLine) {
    return parseDiagnostics
  }

  const commandLine =
    input.kind === 'project' && input.additionalFiles
      ? includeAdditionalFiles(rootCommandLine, input.additionalFiles, typescript)
      : rootCommandLine

  const rootProgram = createDiagnosticsProgram(
    commandLine,
    typecheckSkipLibCheck,
    typescript,
    input.kind === 'files' ? input.files : undefined,
    input.exclude
  )
  const diagnostics = [...parseDiagnostics, ...typescript.getPreEmitDiagnostics(rootProgram)]

  return input.kind === 'files'
    ? diagnostics
    : [
        ...diagnostics,
        ...checkResolvedReferences(
          rootProgram,
          typecheckSkipLibCheck,
          typescript,
          input.exclude,
          input.skipReference
        ),
      ]
}
