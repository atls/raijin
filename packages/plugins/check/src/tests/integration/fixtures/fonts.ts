export const fontWorkspace = {
  'packages/fonts/package.json': '{"name":"fonts","type":"module"}\n',
  'packages/fonts/tsconfig.json':
    '{"compilerOptions":{"module":"NodeNext","skipLibCheck":true,"types":[]},"files":["source.ts"]}\n',
  'packages/fonts/source.ts': 'export const value = 1\n',
  'packages/fonts/Sample Font.ttf': Uint8Array.of(0, 1, 0, 0, 255),
  'packages/fonts/theme.js': "export { default } from './Sample%20Font.ttf'\n",
  'packages/fonts/src/font.test.js': `import assert from 'node:assert/strict'
import test from 'node:test'
import font from '../Sample%20Font.ttf'

test('unit font URL', () => assert.equal(font, new URL('../Sample%20Font.ttf', import.meta.url).href))
`,
  'packages/fonts/integration/font.test.js': `import assert from 'node:assert/strict'
import test from 'node:test'
import font from '../theme.js'

test('integration font URL', () => assert.equal(font, new URL('../Sample%20Font.ttf', import.meta.url).href))
`,
}
