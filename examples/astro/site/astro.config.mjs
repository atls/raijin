import node from '@astrojs/node'
import react from '@astrojs/react'
import { defineConfig } from 'astro/config'

const server = process.env.OUTPUT === 'server'
export default defineConfig({
  output: server ? 'server' : 'static',
  outDir: './output',
  adapter: server ? node({ mode: 'standalone' }) : undefined,
  integrations: [react()],
  vite: { ssr: { noExternal: true, external: ['react', 'react-dom', 'sharp'] } },
})
