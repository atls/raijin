const astroConfig =
  '{"extends":"astro/tsconfigs/strict","include":[".astro/types.d.ts","src/**/*"]}\n'
const workspaceConfig = {
  compilerOptions: { module: 'NodeNext', strict: true, skipLibCheck: true, allowJs: true },
  files: ['source.ts', 'marker.test.js'],
}

export const sitePage = 'packages/site/src/pages/index.astro'
export const siteComponent = 'packages/site/src/widget.astro'
export const docsPage = 'apps/docs/src/pages/index.astro'
export const librarySource = 'packages/lib/source.ts'
export const astroConfigFile = 'packages/site/astro.config.mjs'
export const gitignore = 'node_modules/\n.yarn/\n.pnp.*\ndist/\n'
export const libraryUnitTest = 'library marker runs once'
export const validLibrarySource = 'export const value: number = 1\n'
export const invalidLibrarySource = 'export const value: number = "broken"\n'

const astroManifest = {
  type: 'module',
  scripts: { astro: 'exit 9' },
  dependencies: { astro: '6.4.8' },
  devDependencies: { '@astrojs/check': '0.9.12', typescript: '5.9.3' },
}

const siteAndLibrary = {
  '.gitignore': gitignore,
  'packages/site/package.json': JSON.stringify({
    ...astroManifest,
    name: 'site',
    dependencies: { ...astroManifest.dependencies, lib: 'workspace:*' },
  }),
  'packages/site/tsconfig.json': astroConfig,
  'packages/lib/package.json':
    '{"name":"lib","type":"module","engines":{"node":">=24.15.0 <25"}}\n',
  [astroConfigFile]: 'export default { vite: { define: { __FIXTURE__: true } } }\n',
  [siteComponent]:
    '---\ninterface Props {\n  label: string\n}\nconst { label } = Astro.props\n---\n\n<p>{label}</p>\n',
  'packages/site/src/labels.ts': "export const message = 'Hello'\n",
  [sitePage]:
    "---\nimport Widget from '../widget.astro'\nimport { message } from '../labels'\n---\n\n<p>{message}</p>\n<Widget label='Hi' />\n",
}

export const sharedRootConfig = {
  ...siteAndLibrary,
  'tsconfig.json': JSON.stringify({
    compilerOptions: { module: 'NodeNext', strict: true, skipLibCheck: true },
    include: ['packages/**/*.ts'],
  }),
  [librarySource]: validLibrarySource,
}

export const independentProjects = {
  ...siteAndLibrary,
  'packages/lib/tsconfig.json': JSON.stringify(workspaceConfig),
  'packages/lib/marker.test.js': `import test from 'node:test'\ntest('${libraryUnitTest}', (context) => context.assert.ok(true))\n`,
  [librarySource]: invalidLibrarySource,
  'apps/docs/package.json': JSON.stringify({ ...astroManifest, name: 'docs' }),
  'apps/docs/tsconfig.json': astroConfig,
  [docsPage]: '<p>{missingTitle}</p>\n',
}
