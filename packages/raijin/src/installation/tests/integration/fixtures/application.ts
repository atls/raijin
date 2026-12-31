export const applicationConfigs = {
  'astro.config.mjs':
    "import { defineConfig } from 'astro/config'\nexport default defineConfig({ vite: { resolve: { alias: { '@ui': './src/ui' } } }, integrations: [] })\n",
  'vite.config.ts': "export default { resolve: { alias: { '@ui': './src/ui' } } }\n",
}
