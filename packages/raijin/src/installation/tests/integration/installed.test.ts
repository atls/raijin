import assert                                     from 'node:assert/strict'
import { readFile }                               from 'node:fs/promises'
import { mkdir }                                  from 'node:fs/promises'
import { readdir }                                from 'node:fs/promises'
import { writeFile }                              from 'node:fs/promises'
import { join }                                   from 'node:path'
import { test }                                   from 'node:test'

import { runRaijinInitializer }                   from '../../../index.js'
import { createSha256Digest }                     from '../../../runtime/release.js'
import { readYarnCommand }                        from '../../../yarn/command.js'
import { runYarnCommand as runNativeYarnCommand } from '../../../yarn/command.js'
import { git }                                    from './containers/git.js'
import { withLocalHooks }                         from './containers/git.js'
import { packInstallation }                       from './containers/installation.js'
import { applicationConfigs }                     from './fixtures/application.js'

test('packed Raijin package and checked runtime bootstrap project and library, then update safely', async (context) => {
  const { fixtureRoot, archive, expectedYarnVersion, releaseFixture, initializerOptions } =
    await packInstallation(context)

  const prepare = async (name: string) => {
    const cwd = join(fixtureRoot, name)

    await mkdir(cwd)
    return { cwd, options: initializerOptions(cwd) }
  }

  for await (const scaffoldType of ['project', 'library']) {
    await context.test(`bootstraps and updates a ${scaffoldType}`, async () => {
      const { cwd, options } = await prepare(scaffoldType)

      await runRaijinInitializer({ ...options, argv: ['init', '--type', scaffoldType] })

      if (scaffoldType === 'project') {
        await Promise.all(
          ['--help', '-h'].map(async (flag) => {
            const output = await readYarnCommand(['exec', 'raijin', flag], cwd, {
              packageManager: releaseFixture.packageManager,
              followYarnPath: true,
            })

            assert.match(output, /^Usage:.*init.*update\n$/u)
          })
        )
      }

      assert.equal(
        await readYarnCommand(['--version'], cwd, {
          packageManager: releaseFixture.packageManager,
          followYarnPath: true,
        }),
        `${expectedYarnVersion}\n`
      )
      assert.ok((await readFile(join(cwd, '.pnp.cjs'))).length > 0)
      assert.equal(
        createSha256Digest(await readFile(join(cwd, '.yarn/releases/yarn.js'))),
        releaseFixture.sha256
      )
      assert.equal((await readdir(join(cwd, '.yarn/releases'))).includes('package.json'), false)
      assert.equal(
        (await readdir(join(cwd, '.yarn/releases'))).includes('yarn.js.bootstrap.pending'),
        false
      )
      assert.ok((await readdir(cwd)).includes('tsconfig.json'))

      const tsconfig = await readFile(join(cwd, 'tsconfig.json'))

      await runRaijinInitializer({ ...options, argv: ['update'] })

      assert.deepEqual(await readFile(join(cwd, 'tsconfig.json')), tsconfig)
      assert.equal(
        await readYarnCommand(['--version'], cwd, {
          packageManager: releaseFixture.packageManager,
          followYarnPath: true,
        }),
        `${expectedYarnVersion}\n`
      )
      assert.equal((await readdir(join(cwd, '.yarn/releases'))).includes('yarn.js.pending'), false)
      assert.equal((await readdir(join(cwd, '.yarn/releases'))).includes('package.json'), false)
    })
  }

  await context.test(
    'preserves existing application settings and installs the managed Git hooks',
    async () => {
      const { cwd, options } = await prepare('onboard')

      await writeFile(
        join(cwd, 'package.json'),
        '{"name":"existing","type":"module","scripts":{"verify":"node verify.js"}}\n'
      )
      await writeFile(join(cwd, 'tsconfig.json'), '{"compilerOptions":{"strict":false}}\n')
      await Promise.all(
        Object.entries(applicationConfigs).map(async ([name, contents]) =>
          writeFile(join(cwd, name), contents))
      )
      const template = join(cwd, 'git-template')

      await mkdir(template)
      await git(['init', '--quiet', `--template=${template}`], cwd)

      await withLocalHooks(async () => runRaijinInitializer({ ...options, argv: ['update'] }))

      assert.equal((await git(['config', 'core.hooksPath'], cwd)).stdout.trim(), '.config/husky/_')
      assert.equal(
        await readFile(join(cwd, '.config/husky/pre-commit'), 'utf8'),
        '# Raijin-managed hook\nyarn commit staged\n'
      )
      assert.match(await readFile(join(cwd, '.config/husky/_/h'), 'utf8'), /HUSKY-/)

      const existing = JSON.parse(await readFile(join(cwd, 'package.json'), 'utf-8')) as {
        type: string
        scripts: Record<string, string>
      }

      assert.equal(existing.type, 'module')
      assert.deepEqual(existing.scripts, { verify: 'node verify.js' })
      assert.equal(
        await readFile(join(cwd, 'tsconfig.json'), 'utf-8'),
        '{"compilerOptions":{"strict":false}}\n'
      )
      assert.equal(
        await readYarnCommand(['--version'], cwd, {
          packageManager: releaseFixture.packageManager,
          followYarnPath: true,
        }),
        `${expectedYarnVersion}\n`
      )
      await Promise.all(
        Object.entries(applicationConfigs).map(async ([name, contents]) => {
          assert.equal(await readFile(join(cwd, name), 'utf8'), contents)
        })
      )
      assert.equal((await readdir(cwd)).includes('eslint.config.mjs'), false)
    }
  )

  await context.test(
    'leaves the parent Yarn project untouched during a nested update',
    async () => {
      const parent = join(fixtureRoot, 'parent')
      await mkdir(parent)
      const { cwd, options } = await prepare('parent/separate')

      await writeFile(join(parent, 'package.json'), '{"name":"parent","private":true}\n')
      await writeFile(join(parent, 'yarn.lock'), '# parent lock\n')
      await writeFile(
        join(cwd, 'package.json'),
        '{"name":"nested","type":"module","devDependencies":{"@atls/raijin":"0.7.0"}}\n'
      )
      await writeFile(join(cwd, 'yarn.lock'), '')

      await runRaijinInitializer({ ...options, argv: ['update'] })

      assert.equal(
        createSha256Digest(await readFile(join(cwd, '.yarn/releases/yarn.js'))),
        releaseFixture.sha256
      )
      assert.equal(await readFile(join(parent, 'yarn.lock'), 'utf-8'), '# parent lock\n')
      assert.equal((await readdir(parent)).includes('.yarnrc.yml'), false)
    }
  )

  await context.test('keeps the runtime and package at the monorepo root', async () => {
    const { cwd, options } = await prepare('member-root')

    const memberCwd = join(cwd, 'packages/member')

    await mkdir(memberCwd, { recursive: true })
    await writeFile(
      join(cwd, 'package.json'),
      `${JSON.stringify({
        name: 'monorepo',
        private: true,
        type: 'module',
        packageManager: releaseFixture.packageManager,
        workspaces: ['packages/*'],
        devDependencies: { '@atls/raijin': `file:${archive}` },
      })}\n`
    )
    await writeFile(join(cwd, 'yarn.lock'), '')
    await writeFile(join(memberCwd, 'package.json'), '{"name":"member","type":"module"}\n')
    await runNativeYarnCommand(['install', '--no-immutable'], cwd, {
      packageManager: releaseFixture.packageManager,
      skipInstallHooks: true,
    })

    await runRaijinInitializer({ ...options, argv: ['update'] })

    assert.equal(
      createSha256Digest(await readFile(join(cwd, '.yarn/releases/yarn.js'))),
      releaseFixture.sha256
    )
    assert.ok((await readFile(join(cwd, '.pnp.cjs'))).length > 0)
    assert.equal((await readdir(memberCwd)).includes('.yarnrc.yml'), false)
    assert.equal((await readdir(memberCwd)).includes('yarn.lock'), false)
    await assert.rejects(
      runRaijinInitializer({ ...options, cwd: memberCwd, argv: ['update'] }),
      /package and runtime must share Yarn project root/
    )
  })
})
