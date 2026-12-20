import assert                   from 'node:assert/strict'
import { execFile }             from 'node:child_process'
import { spawn }                from 'node:child_process'
import { once }                 from 'node:events'
import { access }               from 'node:fs/promises'
import { mkdir }                from 'node:fs/promises'
import { mkdtemp }              from 'node:fs/promises'
import { readFile }             from 'node:fs/promises'
import { rm }                   from 'node:fs/promises'
import { writeFile }            from 'node:fs/promises'
import { createServer }         from 'node:net'
import { tmpdir }               from 'node:os'
import { join }                 from 'node:path'
import test                     from 'node:test'
import { setInterval as every } from 'node:timers/promises'
import { fileURLToPath }        from 'node:url'
import { promisify }            from 'node:util'

const execute = promisify(execFile)
const runtime = fileURLToPath(new URL('../../../../../../.yarn/releases/yarn.js', import.meta.url))
const host = '127.0.0.1'
const timeout = 30_000

const environment = (): NodeJS.ProcessEnv => {
  const env = { ...process.env }
  delete env.NODE_OPTIONS
  delete env.INIT_CWD
  delete env.RAIJIN_NODE_LOADER
  delete env.RAIJIN_NODE_LOADER_REGISTRATION
  delete env.RAIJIN_REGISTERED_PNP_LOADER
  env.YARN_ENABLE_IMMUTABLE_INSTALLS = 'false'
  env.ASTRO_TELEMETRY_DISABLED = '1'
  env.ASTRO_DEV_BACKGROUND = '0'
  env.ASTRO_PREVIEW_BACKGROUND = '0'

  return env
}

const run = async (cwd: string, ...args: Array<string>) =>
  execute(process.execPath, [runtime, ...args], { cwd, env: environment(), timeout: 90_000 })

const application = async (
  cwd: string,
  name: string,
  workspaces?: Array<string>
): Promise<void> => {
  await mkdir(join(cwd, 'src/pages'), { recursive: true })
  await writeFile(
    join(cwd, 'package.json'),
    JSON.stringify({
      name,
      private: true,
      type: 'module',
      workspaces,
      devDependencies: { astro: '6.4.8', '@astrojs/check': '0.9.12', typescript: '5.9.3' },
    })
  )
  await writeFile(
    join(cwd, 'tsconfig.json'),
    JSON.stringify({
      extends: 'astro/tsconfigs/strict',
      include: ['.astro/types.d.ts', 'src/**/*'],
    })
  )
  await writeFile(join(cwd, 'custom.mjs'), "export default { outDir: './output' }")
  await writeFile(join(cwd, 'src/style.css'), 'h1 {color:red}')
  await writeFile(
    join(cwd, 'src/pages/index.astro'),
    `---\nimport '../style.css'\n---\n<h1>${name}</h1>`
  )
}

const availablePort = async (): Promise<number> => {
  const server = createServer().listen(0, host)
  await once(server, 'listening')
  const address = server.address()
  await new Promise<void>((resolve) => {
    server.close(() => {
      resolve()
    })
  })
  assert.ok(address && typeof address !== 'string')
  return address.port
}

const waitUntil = async (ready: () => Promise<boolean>, failure: () => string): Promise<void> => {
  const deadline = Date.now() + timeout
  for await (const now of every(150, Date.now)) {
    if (now() >= deadline) break
    if (await ready()) return
  }
  assert.fail(failure())
}

const checkUpdate = async (url: string, cwd: string): Promise<void> => {
  const client = await fetch(new URL('/@vite/client', url)).then(async (response) =>
    response.text())
  const token = client.match(/wsToken\s*=\s*"([^"]+)"/u)?.[1]
  assert.ok(token)
  const socket = new WebSocket(`ws://${new URL(url).host}/?token=${token}`, 'vite-hmr')
  const events: Array<string> = []
  socket.onmessage = ({ data }) => {
    events.push(String(data))
  }

  try {
    await waitUntil(
      async () => events.some((event) => event.includes('"connected"')),
      () => 'Missing HMR connection'
    )
    const style = new URL('/src/style.css', url)
    const stylesheet = await fetch(style)
    assert.equal(stylesheet.status, 200)
    await stylesheet.text()
    await writeFile(join(cwd, 'src/style.css'), 'h1 {color:blue}')
    await waitUntil(
      async () => events.some((event) => event.includes('"update"') && event.includes('style.css')),
      () => events.join('\n')
    )
    assert.match(await (await fetch(style)).text(), /blue/u)
  } finally {
    socket.close()
  }
}

const checkServer = async (
  cwd: string,
  command: 'dev' | 'preview',
  signal: 'SIGINT' | 'SIGTERM'
): Promise<void> => {
  const port = await availablePort()
  const url = `http://${host}:${port}`
  const child = spawn(
    process.execPath,
    [runtime, 'astro', command, '--host', host, '--port', String(port), '--config', 'custom.mjs'],
    {
      cwd,
      env: environment(),
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  )
  const running = (): boolean => child.exitCode === null && child.signalCode === null
  const stop = async (): Promise<void> => {
    const { pid } = child
    if (!pid || !running()) return

    const deadline = AbortSignal.timeout(timeout)
    const closed = once(child, 'close', { signal: deadline })

    if (signal === 'SIGINT') {
      process.kill(-pid, signal)
    } else {
      child.kill(signal)
    }

    try {
      await closed
    } catch (error) {
      if (deadline.aborted && running()) process.kill(-pid, 'SIGKILL')
      throw error
    }
  }

  let output = ''
  const collect = (chunk: Buffer): void => {
    output += chunk.toString()
  }
  child.stdout.on('data', collect)
  child.stderr.on('data', collect)
  try {
    await waitUntil(
      async () => {
        if (!running()) assert.fail(output)
        const response = await fetch(url, { signal: AbortSignal.timeout(3000) }).catch(
          () => undefined
        )
        if (!response) return false
        const html = await response.text()
        assert.equal(response.status, 200)
        assert.match(html, /<h1\b[^>]*>first<\/h1>/u)
        return true
      },
      () => output
    )
    if (command === 'dev' && signal === 'SIGINT') await checkUpdate(url, cwd)
  } finally {
    await stop()
  }
  const probe = createServer().listen(port, host)
  await once(probe, 'listening')
  probe.close()
}

for (const linker of ['pnp', 'node-modules']) {
  test(`runs native workspace Astro commands with ${linker}`, { timeout: 240_000 }, async (
    context
  ) => {
    const root = await mkdtemp(join(tmpdir(), 'astro-cli-'))
    context.after(async () => rm(root, { recursive: true, force: true }))
    const second = join(root, 'second')
    const missing = join(root, 'missing')
    const scripted = join(root, 'scripted')
    await application(root, 'first', ['second', 'missing', 'scripted'])
    await application(second, 'second')
    await mkdir(scripted)
    await writeFile(
      join(scripted, 'package.json'),
      JSON.stringify({
        name: 'scripted',
        private: true,
        scripts: { astro: 'exit 9' },
        devDependencies: { astro: '6.4.8' },
      })
    )
    await mkdir(missing)
    await writeFile(
      join(missing, 'package.json'),
      JSON.stringify({ name: 'missing', private: true })
    )
    await writeFile(join(root, '.yarnrc.yml'), `nodeLinker: ${linker}\npnpEnableEsmLoader: true\n`)
    await run(root, 'install')

    await assert.rejects(run(root, 'workspace', 'scripted', 'astro', 'build'), { code: 9 })
    await assert.rejects(run(scripted, 'astro', 'info'), { code: 9 })
    const binary = await run(scripted, 'run', '-B', 'astro', '--version')
    assert.match(binary.stdout, /6\.4\.8/u)
    const version = await run(root, 'workspace', 'second', 'astro', '--version')
    assert.match(version.stdout, /6\.4\.8/u)
    const add = await run(second, 'astro', 'add', '--help')
    assert.match(add.stdout, /astro add/u)

    await run(root, 'astro', 'sync')
    await access(join(root, '.astro/types.d.ts'))
    await run(root, 'workspace', 'second', 'astro', 'check')
    await access(join(second, '.astro/types.d.ts'))
    await run(second, 'astro', 'build')
    await run(root, 'astro', 'build', '--config', 'custom.mjs')
    assert.match(await readFile(join(second, 'dist/index.html'), 'utf8'), /<h1>second<\/h1>/u)
    assert.match(await readFile(join(root, 'output/index.html'), 'utf8'), /<h1>first<\/h1>/u)
    await context.test(
      'serves the app, applies HMR and releases the ports on Ctrl+C and SIGTERM',
      { skip: process.platform === 'win32' && 'Requires POSIX process groups' },
      async () => {
        await checkServer(root, 'dev', 'SIGINT')
        await checkServer(root, 'dev', 'SIGTERM')
        await checkServer(root, 'preview', 'SIGTERM')
      }
    )
    await assert.rejects(run(missing, 'astro', 'sync'), { code: 1 })
    await writeFile(join(second, 'exit.mjs'), 'process.exit(17)')
    await assert.rejects(
      run(root, 'workspace', 'second', 'astro', 'build', '--config', 'exit.mjs'),
      { code: 17 }
    )
    await assert.rejects(run(second, 'astro', 'build', '--site', 'not-a-url'), {
      code: 1,
    })
    await assert.rejects(run(second, 'astro', 'build', '--config', 'missing.mjs'), {
      code: 1,
    })
    await writeFile(
      join(second, 'src/pages/broken.astro'),
      "---\nimport bad from './missing.js'\n---\n{bad}"
    )
    await assert.rejects(run(second, 'astro', 'build'), { code: 1 })
  })
}
