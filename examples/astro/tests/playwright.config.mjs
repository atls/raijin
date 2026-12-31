import { defineConfig } from '@playwright/test'

export default defineConfig({
  testMatch: 'production.mjs',
  workers: 1,
  reporter: 'list',
  use: { browserName: 'chromium' },
  webServer: [
    {
      command: 'python3 -m http.server 4371 --bind 127.0.0.1',
      cwd: '../static',
      url: 'http://127.0.0.1:4371/',
    },
    {
      command: 'npm start',
      cwd: '../server',
      env: { HOST: '127.0.0.1', PORT: '4372', NODE_ENV: 'production' },
      url: 'http://127.0.0.1:4372/',
    },
  ],
})
