import type { Config }                        from 'prettier'
import type { Plugin }                        from 'prettier'

import type { PrettierProjectConfig }         from './project.interfaces.js'
import type { ResolvePrettierProjectOptions } from './project.interfaces.js'

import { readFile }                           from 'node:fs/promises'
import { createRequire }                      from 'node:module'
import { dirname }                            from 'node:path'
import { extname }                            from 'node:path'
import { join }                               from 'node:path'
import { pathToFileURL }                      from 'node:url'

import { resolveConfig }                      from 'prettier'
import { resolveConfigFile }                  from 'prettier'

import { resolveRaijinRuntimePath }           from '../../../runtime/runtime-resolver.js'
import { createPrettierDefaults }             from '../defaults.js'
import { withAstroTypeScript }                from './astro.js'

const mergePlugins = (defaults: Config['plugins'], project: Config['plugins']): Config['plugins'] =>
  Array.from(new Set([...(defaults ?? []), ...(project ?? [])]))

const loadPlugin = async (specifier: string, issuer: string): Promise<Plugin> => {
  const require = createRequire(issuer)
  const importedPlugin = (await import(
    pathToFileURL(require.resolve(specifier)).href
  )) as Plugin & {
    default?: Plugin
  }

  return importedPlugin.default ?? importedPlugin
}

const loadPlugins = async (
  plugins: Config['plugins'],
  filepath: string
): Promise<Config['plugins']> =>
  Promise.all(
    (plugins ?? []).map(async (plugin) =>
      typeof plugin === 'string'
        ? loadPlugin(plugin, (await resolveConfigFile(filepath)) ?? filepath)
        : plugin)
  )

export const resolvePrettierProjectIgnorePatterns = async (cwd: string): Promise<Array<string>> => {
  const content = await readFile(join(cwd, 'package.json'), 'utf8')
  const manifest = JSON.parse(content) as { formatterIgnorePatterns?: Array<string> }

  return manifest.formatterIgnorePatterns ?? []
}

export const resolvePrettierProject = async ({
  filepath,
  plugin,
}: ResolvePrettierProjectOptions): Promise<PrettierProjectConfig> => {
  const defaults = await createPrettierDefaults(plugin)
  const project = await resolveConfig(filepath)
  const plugins = mergePlugins(defaults.plugins, await loadPlugins(project?.plugins, filepath))

  if (
    extname(filepath) === '.astro' &&
    !plugins?.some(
      (entry) =>
        typeof entry === 'object' && 'parsers' in entry && entry.parsers?.astro !== undefined
    )
  ) {
    const issuer = resolveRaijinRuntimePath(dirname(filepath), '@atls/raijin/package.json')

    return {
      ...defaults,
      ...project,
      plugins: [
        ...(plugins ?? []),
        withAstroTypeScript(await loadPlugin('prettier-plugin-astro', issuer)),
      ],
    }
  }

  return { ...defaults, ...project, plugins }
}
