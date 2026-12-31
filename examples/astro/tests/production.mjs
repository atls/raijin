import { readdir, rename } from 'node:fs/promises'
import { join } from 'node:path'

import { expect } from '@playwright/test'
import { test } from '@playwright/test'

const title = 'Portable counter'
const server = 'http://127.0.0.1:4372'

for (const [mode, origin] of [
  ['static', 'http://127.0.0.1:4371'],
  ['server', server],
]) {
  test(`${mode} serves transferred assets and hydrates the shared counter`, async ({ page }) => {
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    const response = await page.goto(`${origin}/?id=first`)
    expect(response.status()).toBe(200)
    await expect(page.getByRole('heading', { name: title })).toBeVisible()
    await expect(page.locator('#request')).toHaveText(mode === 'static' ? 'static' : 'first')
    await expect(page.locator('img')).toHaveJSProperty('naturalWidth', 24)
    const counter = page.locator('astro-island:not([ssr]) button')
    await expect(counter).toHaveText(`${title}: 0`)
    await counter.click()
    await expect(counter).toHaveText(`${title}: 1`)
    expect(errors).toEqual([])
  })

  test(`${mode} exposes a missing island module`, async ({ page }) => {
    const root = mode === 'static' ? '../static' : '../server/output/client'
    const assets = join(root, '_astro')
    const modules = (await readdir(assets)).filter((file) => /^Counter[.].+[.]js$/u.test(file))
    expect(modules).toHaveLength(1)
    const [file] = modules
    const path = join(assets, file)
    await rename(path, file)
    try {
      const missing = page.waitForResponse(`${origin}/_astro/${file}`)
      await page.goto(origin)
      expect((await missing).status()).toBe(404)
      const counter = page.locator('astro-island[ssr] button')
      await counter.click()
      await expect(counter).toHaveText(`${title}: 0`)
    } finally {
      await rename(file, path)
    }
  })
}

test('standalone renders each request and serves its API', async ({ request }) => {
  for await (const id of ['second', 'third']) {
    const page = await request.get(`${server}/?id=${id}`)
    expect(page.status()).toBe(200)
    expect(await page.text()).toContain(`id="request">${id}</p>`)
    const api = await request.get(`${server}/status.json?id=${id}`)
    expect(api.status()).toBe(200)
    expect(await api.json()).toEqual({ title, id })
  }
})
