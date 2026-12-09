import type { webpack as wp } from '@atls/raijin/webpack'

const PLUGIN_NAME = 'RaijinServiceRuntimeBanner'
const CREATE_REQUIRE_BINDING = 'raijinCreateRequire'
const ASCII_UNICODE_ESCAPE = /\\u(?:00([0-7][\da-fA-F])|\{0*([0-7][\da-fA-F])\})/g

const createRuntimeBanner = (source: string): string => {
  const normalized = source.replace(ASCII_UNICODE_ESCAPE, (_match, short, braced) =>
    String.fromCharCode(Number.parseInt(short ?? braced, 16)))
  let binding = CREATE_REQUIRE_BINDING

  while (normalized.includes(binding)) {
    binding += '_'
  }

  return `import { createRequire as ${binding} } from 'node:module'\nconst require = ${binding}(import.meta.url)\nconst __filename = import.meta.filename\n`
}

export const createRuntimeBannerPlugin = (webpack: typeof wp): wp.WebpackPluginInstance => ({
  apply(compiler) {
    compiler.hooks.compilation.tap(PLUGIN_NAME, (compilation) => {
      compilation.hooks.processAssets.tap(
        { name: PLUGIN_NAME, stage: webpack.Compilation.PROCESS_ASSETS_STAGE_ADDITIONS },
        () => {
          const files = new Set(Array.from(compilation.chunks).flatMap((chunk) => [...chunk.files]))

          for (const file of files) {
            if (file.endsWith('.js')) {
              compilation.updateAsset(
                file,
                (source) =>
                  new webpack.sources.ConcatSource(
                    createRuntimeBanner(source.source().toString()),
                    source
                  )
              )
            }
          }
        }
      )
    })
  },
})
