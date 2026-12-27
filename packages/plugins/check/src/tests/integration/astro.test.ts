import assert            from 'node:assert/strict'
import { execFile }      from 'node:child_process'
import { access }        from 'node:fs/promises'
import { copyFile }      from 'node:fs/promises'
import { mkdir }         from 'node:fs/promises'
import { mkdtemp }       from 'node:fs/promises'
import { readFile }      from 'node:fs/promises'
import { realpath }      from 'node:fs/promises'
import { rm }            from 'node:fs/promises'
import { writeFile }     from 'node:fs/promises'
import { tmpdir }        from 'node:os'
import { dirname }       from 'node:path'
import { join }          from 'node:path'
import { test }          from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify }     from 'node:util'

const execute = promisify(execFile)
const runtime = fileURLToPath(new URL('../../../../../../.yarn/releases/yarn.js', import.meta.url))
const page = 'packages/site/src/pages/index.astro'
const component = 'packages/site/src/widget.astro'
const sibling = 'packages/lib/source.ts'
const goodPage = "---\nimport Widget from '../widget.astro'\n---\n\n<Widget label='Hi' />\n"
const goodLibrary = 'export const value: number = 1\n'
const checkScope = /Astro check \(application scope\): packages\/site/gu

const environment = (): NodeJS.ProcessEnv => {
  const env = {
    ...process.env,
    ASTRO_TELEMETRY_DISABLED: '1',
    GITHUB_ACTIONS: 'true',
    YARN_ENABLE_IMMUTABLE_INSTALLS: 'false',
    YARN_NETWORK_CONCURRENCY: '8',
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
  ])
    Reflect.deleteProperty(env, key)

  return env
}

test(
  'checks installed Astro applications alongside ordinary TypeScript packages',
  {
    timeout: 240_000,
  },
  async (context) => {
    const fixture = await realpath(await mkdtemp(join(tmpdir(), 'raijin-astro-check-')))
    const archive = join(fixture, 'raijin.tgz')
    const env = environment()

    context.after(async () => rm(fixture, { recursive: true, force: true }))
    await execute(
      process.execPath,
      [runtime, 'workspace', '@atls/raijin', 'pack', '--out', archive],
      { env }
    )

    for await (const linker of ['pnp', 'node-modules']) {
      await context.test(linker, async () => {
        const cwd = join(fixture, linker)
        const yarn = join(cwd, '.yarn/releases/yarn.js')
        const run = async (...args: Array<string>) =>
          execute(process.execPath, [yarn, ...args], { cwd, env })
        const git = async (...args: Array<string>) => execute('git', args, { cwd, env })
        const write = async (path: string, value: string): Promise<void> => {
          const destination = join(cwd, path)
          await mkdir(dirname(destination), { recursive: true })
          await writeFile(destination, value)
        }
        const input = {
          'package.json': JSON.stringify({
            name: 'astro-consumer',
            private: true,
            type: 'module',
            workspaces: ['packages/*'],
            devDependencies: { '@atls/raijin': 'file:../raijin.tgz' },
          }),
          '.yarnrc.yml': `nodeLinker: ${linker}\npnpEnableEsmLoader: true\nyarnPath: .yarn/releases/yarn.js\n`,
          'tsconfig.json':
            '{"compilerOptions":{"module":"NodeNext","strict":true,"skipLibCheck":true},"include":["packages/**/*.ts"]}\n',
          '.gitignore': 'node_modules/\n.yarn/\n.pnp.*\ndist/\n',
          'packages/site/package.json': JSON.stringify({
            name: 'site',
            type: 'module',
            scripts: { astro: 'exit 9' },
            dependencies: { astro: '6.4.8', lib: 'workspace:*' },
            devDependencies: { '@astrojs/check': '0.9.12', typescript: '5.9.3' },
          }),
          'packages/site/tsconfig.json':
            '{"extends":"astro/tsconfigs/strict","include":[".astro/types.d.ts","src/**/*"]}\n',
          'packages/site/astro.config.mjs':
            'export default { vite: { define: { __FIXTURE__: true } } }\n',
          'packages/lib/package.json': '{"name":"lib","type":"module"}\n',
          'packages/site/src/widget.astro':
            '---\ninterface Props {\n  label: string\n}\nconst { label } = Astro.props\n---\n\n<p>{label}</p>\n',
          [page]: goodPage,
          [sibling]: goodLibrary,
        }
        await Promise.all(Object.entries(input).map(async ([path, value]) => write(path, value)))
        await mkdir(dirname(yarn), { recursive: true })
        await copyFile(runtime, yarn)
        await run('install')
        await run('install', '--immutable')
        await run('format')

        const config = await readFile(join(cwd, 'packages/site/astro.config.mjs'), 'utf8')
        const canonicalPage = await readFile(join(cwd, page), 'utf8')
        const canonicalLibrary = await readFile(join(cwd, sibling), 'utf8')
        const root = await run('check', '--verify')
        assert.equal([...root.stdout.matchAll(checkScope)].length, 1)
        assert.match(root.stdout, /Result \(\d+ files\):[\s\S]*- 0 errors/u)
        await access(join(cwd, 'packages/site/.astro/types.d.ts'))
        const selected = await run('workspace', 'site', 'check', '--verify')
        assert.equal([...selected.stdout.matchAll(checkScope)].length, 1)
        const explicit = await run('check', '--verify', page, component)
        assert.equal([...explicit.stdout.matchAll(checkScope)].length, 1)
        assert.equal(await readFile(join(cwd, 'packages/site/astro.config.mjs'), 'utf8'), config)

        const invalid = 'export const value: number = "broken"\n'
        await write(sibling, invalid)
        await run('format', sibling)
        await assert.rejects(run('check', '--verify'), { code: 1, stdout: /TS2322/u })
        await write(sibling, canonicalLibrary)

        if (linker === 'node-modules') {
          await write(page, canonicalPage.replace(/label=(['"])Hi\1/u, 'label={42}'))
          await assert.rejects(run('check', '--verify', page), { code: 1, stdout: /2322/u })
          await write(page, '<p>{missingName}</p>\n')
          await assert.rejects(run('check', '--verify', page), { code: 1, stdout: /missingName/u })
          await write(page, '<div    id="drift">Example</div>\n')
          const drift = await readFile(join(cwd, page), 'utf8')
          await assert.rejects(run('check', '--verify', page), { code: 1, stderr: /Format drift/u })
          assert.equal(await readFile(join(cwd, page), 'utf8'), drift)
          await write(page, canonicalPage)

          await write(page, "<div set:html={'ok'} set:text={'conflict'} />\n")
          await assert.rejects(run('lint', page), {
            code: 1,
            stdout: /astro\/no-conflict-set-directives/u,
          })
          await write(page, canonicalPage)

          const generated = 'packages/site/.astro/hidden.test.js'
          const broken = 'throw new Error("generated test must not run");\n'
          await write(generated, broken)
          await run('format', generated)
          await run('lint', generated)
          await run('check', '--verify')
          assert.equal(await readFile(join(cwd, generated), 'utf8'), broken)

          await write('.gitignore', `${input['.gitignore']}.astro/\n`)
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
          await write(sibling, canonicalLibrary.replace('1', '2'))
          const affected = await run('check', '--verify', '--since', 'HEAD')
          assert.equal([...affected.stdout.matchAll(checkScope)].length, 1)
          await write('packages/lib/orphan.astro', '<p>Detached template</p>\n')
          await assert.rejects(run('check', '--verify', 'packages/lib/orphan.astro'), {
            code: 1,
            stdout: /Cannot determine an Astro application/u,
          })
          await rm(join(cwd, 'packages/lib/orphan.astro'))
          await rm(join(cwd, 'tsconfig.json'))
          await write(
            'packages/lib/tsconfig.json',
            '{"compilerOptions":{"module":"NodeNext","strict":true,"skipLibCheck":true},"files":["source.ts"]}\n'
          )
          await write(sibling, invalid)
          await run('format', 'packages/lib')
          await assert.rejects(run('check', '--verify', 'packages'), {
            code: 1,
            stdout: /TS2322/u,
          })
        }
      })
    }
  }
)
