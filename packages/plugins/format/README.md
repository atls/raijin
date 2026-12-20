# Project formatting

Formats project files through Prettier, using the project's configuration and Raijin's supported defaults.

## Usage

```sh
yarn format
yarn format src/index.ts
```

## Responsibilities

Explicit targets are resolved from the invocation directory. With no targets, the command selects project sources. Generated output, configured ignores, and files matched by `.gitignore` files from the invocation directory down to each file remain excluded, including explicitly named targets. At a PnP project root, Yarn's declared `pnpIgnorePatterns` also exclude independent nested projects. Nested `.gitignore` files affect only their own subtrees; user-authored declaration files remain format candidates unless ignored. Missing explicit targets and formatter failures return a nonzero result. Read-only formatting verification is exposed through `yarn check --verify`.

## Import alignment

Raijin aligns the opening quotes of module paths in single-line imports, including side-effect imports. Side effects keep their order and group boundaries. Files with only side-effect imports use a single space after import. Comments, import attributes and multiline declarations keep their usual formatting.

## TypeScript unions

Raijin’s Prettier plugin prints unions of six or more members vertically, with a leading pipe on each line. For up to five members, Prettier chooses the layout based on the available width.

## Verification

Run from the repository root:

```sh
yarn test unit --target packages/plugins/format
```
