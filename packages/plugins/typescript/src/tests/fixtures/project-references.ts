export const canonicalReferenceFiles = {
  'tsconfig.json': JSON.stringify({
    files: ['root.ts'],
    references: [{ path: './planned-link' }, { path: './included' }],
  }),
  'root.ts': 'export const root: string = true\n',
  'planned/tsconfig.json': '{"compilerOptions":{"composite":true},"files":["index.ts"]}\n',
  'planned/index.ts': 'export const planned: string = true\n',
  'included/tsconfig.json': JSON.stringify({
    compilerOptions: { composite: true },
    files: ['index.ts'],
    references: [{ path: '../nested' }],
  }),
  'included/index.ts': 'export const included: string = true\n',
  'nested/tsconfig.json': '{"compilerOptions":{"composite":true},"files":["index.ts"]}\n',
  'nested/index.ts': 'export const nested: string = true\n',
}

export const transitiveReferenceFiles = {
  'tsconfig.json': '{"files":["root.ts"],"references":[{"path":"./packages/app"}]}\n',
  'root.ts': 'export const root: string = 1\n',
  'packages/app/tsconfig.json': JSON.stringify({
    compilerOptions: {
      composite: true,
      declaration: true,
      declarationMap: true,
      incremental: true,
      outDir: 'dist',
      rootDir: 'src',
      sourceMap: true,
    },
    files: ['src/index.ts'],
    references: [{ path: '../lib' }],
  }),
  'packages/app/src/index.ts':
    "import { lib } from '../../lib/dist/index.js'\n\nexport const app: number = 'app'\nexport { lib }\n",
  'packages/lib/tsconfig.json': JSON.stringify({
    compilerOptions: {
      composite: true,
      declaration: true,
      declarationMap: true,
      incremental: true,
      outDir: 'dist',
      rootDir: 'src',
      sourceMap: true,
    },
    files: ['src/index.ts'],
  }),
  'packages/lib/src/index.ts': 'export const lib: string = true\n',
}

export const sharedReferenceFiles = {
  'tsconfig.json': JSON.stringify({
    files: [],
    references: [{ path: './packages/left' }, { path: './packages/right' }],
  }),
  'packages/left/tsconfig.json': JSON.stringify({
    compilerOptions: { composite: true },
    files: ['src/index.ts'],
    references: [{ path: '../shared' }],
  }),
  'packages/left/src/index.ts': 'export const left: string = 1\n',
  'packages/right/tsconfig.json': JSON.stringify({
    compilerOptions: { composite: true },
    files: ['src/index.ts'],
    references: [{ path: '../shared' }],
  }),
  'packages/right/src/index.ts': 'export const right: string = 1\n',
  'packages/shared/tsconfig.json': JSON.stringify({
    compilerOptions: { composite: true },
    files: ['src/index.ts'],
  }),
  'packages/shared/src/index.ts': 'export const shared: string = 1\n',
}
