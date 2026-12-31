import type { TestContext } from 'node:test'

import { execFile }         from 'node:child_process'
import { copyFile }         from 'node:fs/promises'
import { mkdir }            from 'node:fs/promises'
import { mkdtemp }          from 'node:fs/promises'
import { readFile }         from 'node:fs/promises'
import { realpath }         from 'node:fs/promises'
import { rm }               from 'node:fs/promises'
import { writeFile }        from 'node:fs/promises'
import { tmpdir }           from 'node:os'
import { delimiter }        from 'node:path'
import { dirname }          from 'node:path'
import { join }             from 'node:path'
import { fileURLToPath }    from 'node:url'
import { promisify }        from 'node:util'

const execute = promisify(execFile)
const repoRoot = fileURLToPath(new URL('../../../../../../../', import.meta.url))
const runtime = join(repoRoot, '.yarn/releases/yarn.js')

type ConsumerOptions = {
  readonly linker: 'node-modules' | 'pnp'
  readonly workspaces: ReadonlyArray<string>
  readonly files: Readonly<Record<string, Uint8Array | string>>
}

const consumerEnvironment = (): NodeJS.ProcessEnv => {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    ASTRO_TELEMETRY_DISABLED: '1',
    GITHUB_ACTIONS: 'true',
    YARN_ENABLE_IMMUTABLE_INSTALLS: 'false',
    YARN_NETWORK_CONCURRENCY: '8',
  }
  const binFolder = env.BERRY_BIN_FOLDER

  if (binFolder && env.PATH) {
    env.PATH = env.PATH.split(delimiter)
      .filter((path) => path !== binFolder)
      .join(delimiter)
  }

  for (const key of [
    'NODE_OPTIONS',
    'NODE_PATH',
    'NODE_TEST_CONTEXT',
    'RAIJIN_NODE_LOADER',
    'RAIJIN_NODE_LOADER_REGISTRATION',
    'RAIJIN_REGISTERED_PNP_LOADER',
    'INIT_CWD',
    'PROJECT_CWD',
    'YARN_YARN_PATH',
    'YARN_IGNORE_PATH',
    'BERRY_BIN_FOLDER',
    'npm_execpath',
    'npm_node_execpath',
  ]) {
    Reflect.deleteProperty(env, key)
  }

  return env
}

export const packInstalledConsumer = async (context: TestContext) => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'raijin-check-consumer-')))
  const archive = join(root, 'raijin.tgz')
  const env = consumerEnvironment()

  context.after(async () => rm(root, { recursive: true, force: true }))
  await execute(
    process.execPath,
    [runtime, 'workspace', '@atls/raijin', 'pack', '--out', archive],
    {
      cwd: repoRoot,
      env,
    }
  )

  return async (name: string, { linker, workspaces, files }: ConsumerOptions) => {
    const cwd = join(root, name)
    const yarn = join(cwd, '.yarn/releases/yarn.js')
    const write = async (path: string, content: Uint8Array | string): Promise<void> => {
      const file = join(cwd, path)

      await mkdir(dirname(file), { recursive: true })
      await writeFile(file, content)
    }
    const runAt = async (path: string, ...args: Array<string>) =>
      execute(process.execPath, [yarn, ...args], {
        cwd: join(cwd, path),
        env,
        maxBuffer: 8 * 1024 * 1024,
      })
    const run = async (...args: Array<string>) => runAt('.', ...args)
    const read = async (path: string): Promise<string> => readFile(join(cwd, path), 'utf8')
    const commitBaseline = async () => {
      const git = async (...args: Array<string>) => execute('git', args, { cwd, env })
      await git('init', '--quiet')
      await git('add', '.')
      await git(
        '-c',
        'user.name=Fixture',
        '-c',
        'user.email=fixture@example.test',
        '-c',
        'commit.gpgsign=false',
        'commit',
        '--quiet',
        '-m',
        'baseline'
      )
    }

    const input = {
      'package.json': JSON.stringify({
        name,
        private: true,
        type: 'module',
        workspaces,
        devDependencies: { '@atls/raijin': 'file:../raijin.tgz' },
      }),
      '.yarnrc.yml': `nodeLinker: ${linker}\npnpEnableEsmLoader: true\nyarnPath: .yarn/releases/yarn.js\n`,
      ...files,
    }
    await Promise.all(Object.entries(input).map(async ([path, content]) => write(path, content)))
    await mkdir(dirname(yarn), { recursive: true })
    await copyFile(runtime, yarn)
    await run('install')

    return { cwd, run, runAt, write, read, commitBaseline }
  }
}
