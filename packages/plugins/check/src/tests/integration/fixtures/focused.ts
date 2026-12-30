export const appDirectory = 'packages/app'
export const appSource = 'packages/app/source.ts'

const compilerOptions = {
  module: 'NodeNext',
  moduleResolution: 'NodeNext',
  skipLibCheck: true,
  types: [],
}

export const focusedWorkspace = {
  '.prettierrc.mjs': 'export default { singleQuote: false }\n',
  'eslint.config.mjs':
    "export default [{ files: ['**/*.ts'], rules: { 'no-console': 'error' } }]\n",
  'tsconfig.json': JSON.stringify({
    compilerOptions: { ...compilerOptions, noUnusedLocals: false },
    include: [appSource],
  }),
  'packages/app/.prettierrc.mjs': 'export default { singleQuote: true }\n',
  'packages/app/eslint.config.mjs':
    "export default [{ files: ['**/*.ts'], rules: { 'no-console': 'off' } }]\n",
  'packages/app/tsconfig.json': JSON.stringify({
    compilerOptions: { ...compilerOptions, noUnusedLocals: true },
    files: ['source.ts'],
  }),
  'packages/app/package.json': '{"name":"app","type":"module"}\n',
  [appSource]: "export {};\nconst unused = 1;\nconsole.log('hello');\n",
  'packages/app/source.test.js': "import test from 'node:test'\ntest('unit', () => {})\n",
  'packages/app/integration/source.test.js':
    "import test from 'node:test'\ntest('integration', () => {})\n",
}
