export const workspaces = {
  'package.json': '{"private":true,"workspaces":["packages/*"]}',
  'packages/app/package.json': '{"name":"app"}',
  'packages/app/source.ts': 'export const app = true\n',
  'packages/lib/package.json': '{"name":"lib"}',
  'packages/lib/source.ts': 'export const lib = true\n',
}
