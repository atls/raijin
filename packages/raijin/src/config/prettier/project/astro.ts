import type { AstPath } from 'prettier'
import type { Plugin }  from 'prettier'
import type { Printer } from 'prettier'

type AstroNode = {
  readonly type: string
  readonly openingElement?: {
    readonly name: { readonly name?: string }
    readonly attributes: ReadonlyArray<unknown>
  }
}

const isTypeScriptBlock = (node: AstroNode): boolean =>
  node.type === 'AstroFrontmatter' ||
  (node.type === 'JSXElement' &&
    node.openingElement?.name.name === 'script' &&
    node.openingElement.attributes.length === 0)

export const withAstroTypeScript = (plugin: Plugin): Plugin => {
  const printer = plugin.printers?.astro
  const embed = printer?.embed
  if (!embed) return plugin

  const embedBlock: NonNullable<Printer['embed']> = (path: AstPath<AstroNode>, options) => {
    const embedded = embed(path, options)
    if (typeof embedded !== 'function' || !isTypeScriptBlock(path.node)) return embedded

    return async (textToDoc, print, embeddedPath, embeddedOptions) =>
      embedded(
        async (source, settings) =>
          textToDoc(
            source,
            settings.parser === 'babel-ts' ? { ...settings, parser: 'typescript' } : settings
          ),
        print,
        embeddedPath,
        embeddedOptions
      )
  }

  return { ...plugin, printers: { ...plugin.printers, astro: { ...printer, embed: embedBlock } } }
}
