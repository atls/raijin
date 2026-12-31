import { workspaces } from '../../../tests/fixtures/project.js'

export const sharedRootConfig = {
  ...workspaces,
  'tsconfig.json': '{"include":["packages/**/*.ts"]}',
}
export const independentAppConfig = {
  ...sharedRootConfig,
  'packages/app/tsconfig.json': '{"files":["source.ts"]}',
}
export const mixedWorkspaces = {
  ...workspaces,
  'packages/app/package.json': '{"name":"app","dependencies":{"astro":"6.4.8"}}',
  'packages/lib/tsconfig.json': '{"files":["source.ts"]}',
}
