export const alphaSource = 'packages/alpha/alpha.ts'
export const betaSource = 'packages/beta/beta.ts'
export const outsideConfig = 'packages/alpha/outside-config.ts'

export const sharedProject = {
  'eslint.config.mjs': `import { eslintconfig } from '@atls/raijin/eslint'\nexport default [{ ignores: ['${outsideConfig}'] }, ...eslintconfig]\n`,
  'packages/alpha/package.json': '{"name":"alpha","type":"module"}\n',
  'packages/beta/package.json': '{"name":"beta","type":"module"}\n',
  'tsconfig.json': JSON.stringify({
    compilerOptions: { module: 'NodeNext', strict: true, skipLibCheck: true, types: [] },
    files: [alphaSource, betaSource, 'packages/common/common.ts', 'packages/common/unselected.ts'],
  }),
  [alphaSource]: "import '../common/common.js'\nexport const alpha: number = 'alpha'\n",
  [betaSource]: "import '../common/common.js'\nexport const beta: number = 'beta'\n",
  'packages/common/common.ts': "export const common: number = 'common'\n",
  'packages/common/unselected.ts': "export const unselected: number = 'unselected'\n",
  [outsideConfig]: "export const outside: number = 'outside'\n",
}
