import { strict as assert } from 'node:assert'
import { mkdtemp }          from 'node:fs/promises'
import { readFile }         from 'node:fs/promises'
import { readdir }          from 'node:fs/promises'
import { mkdir }            from 'node:fs/promises'
import { writeFile }        from 'node:fs/promises'
import { rm }               from 'node:fs/promises'
import { tmpdir }           from 'node:os'
import { join }             from 'node:path'
import { test }             from 'node:test'
import { pathToFileURL }    from 'node:url'

import { nodeLoaderPath }   from '@atls/raijin/webpack'
import { protoLoaderPath }  from '@atls/raijin/webpack'
import { tsLoaderPath }     from '@atls/raijin/webpack'
import { webpack }          from '@atls/raijin/webpack'

import { WebpackConfig }    from '../configuration.js'

const createConfig = async (
  cwd: string,
  environment: 'development' | 'production' = 'production',
  standalone = false
) =>
  (
    await new WebpackConfig(
      webpack,
      { nodeLoader: nodeLoaderPath, protoLoader: protoLoaderPath, tsLoader: tsLoaderPath },
      cwd,
      join(cwd, 'dist'),
      [],
      standalone
    ).build(environment)
  ).configuration

test('should prefer runtime JavaScript before TypeScript declarations for extensionless imports', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'code-service-webpack-config-'))

  await writeFile(join(cwd, 'package.json'), JSON.stringify({ type: 'module' }))

  const config = await createConfig(cwd)

  assert.ok(config.resolve)
  assert.deepEqual(config.resolve.extensionAlias, {
    '.js': ['.js', '.tsx', '.ts'],
    '.jsx': ['.jsx', '.tsx', '.ts'],
    '.mjs': ['.mjs', '.mts'],
  })
  assert.deepEqual(config.resolve.extensions, ['.js', '.tsx', '.ts'])
})

test('should reject non ESM service workspaces', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'code-service-webpack-config-'))

  await writeFile(join(cwd, 'package.json'), JSON.stringify({ type: 'commonjs' }))

  await assert.rejects(
    new WebpackConfig(
      webpack,
      {
        nodeLoader: 'node-loader',
        protoLoader: 'proto-loader',
        tsLoader: 'ts-loader',
      },
      cwd,
      join(cwd, 'dist')
    ).build(),
    /supports only ESM workspaces/
  )
})

test('should keep development service output as ESM while using HMR-supported chunks', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'code-service-webpack-config-'))

  await writeFile(join(cwd, 'package.json'), JSON.stringify({ type: 'module' }))

  const config = await createConfig(cwd, 'development')

  assert.ok(config.output)

  const { output } = config

  assert.equal(output.chunkFormat, 'commonjs')
  assert.equal(output.module, true)
  assert.deepEqual(output.library, { type: 'module' })
  assert.deepEqual(config.experiments, { outputModule: true })
  assert.equal(config.externalsType, 'import')
  assert.equal(config.resolve?.extensionAlias?.['.cjs'], undefined)
})

test('should keep optional dependency imports lazy in ESM production builds', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'code-service-webpack-config-'))

  await mkdir(join(cwd, 'src'))
  await writeFile(
    join(cwd, 'package.json'),
    JSON.stringify({
      type: 'module',
      optionalDependencies: {
        '@fastify/swagger-ui': '^5',
      },
    })
  )
  await writeFile(
    join(cwd, 'src/index.ts'),
    `export const loadSwaggerUi = async () => import('@fastify/swagger-ui')\n`
  )

  const config = await createConfig(cwd)

  const compiler = webpack(config)

  await new Promise<void>((resolve, reject) => {
    compiler.run((error, stats) => {
      compiler.close((closeError) => {
        if (error || closeError) {
          reject(error || closeError)
        } else if (stats?.hasErrors()) {
          reject(new Error(stats.toString({ all: false, errors: true })))
        } else {
          resolve()
        }
      })
    })
  })

  const output = await readFile(join(cwd, 'dist/index.js'), 'utf-8')

  assert.match(output, /import\("@fastify\/swagger-ui"\)/)
  assert.doesNotMatch(output, /import \* as .* from "@fastify\/swagger-ui"/)
})

test('should keep static dependency imports as ESM module externals', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'code-service-webpack-config-'))

  await mkdir(join(cwd, 'src'))
  await writeFile(
    join(cwd, 'package.json'),
    JSON.stringify({
      type: 'module',
      dependencies: {
        react: '^19',
      },
    })
  )
  await writeFile(
    join(cwd, 'src/index.ts'),
    `import React from 'react'

export const element = React.createElement('div')
`
  )

  const config = await createConfig(cwd)

  const compiler = webpack(config)

  await new Promise<void>((resolve, reject) => {
    compiler.run((error, stats) => {
      compiler.close((closeError) => {
        if (error || closeError) {
          reject(error || closeError)
        } else if (stats?.hasErrors()) {
          reject(new Error(stats.toString({ all: false, errors: true })))
        } else {
          resolve()
        }
      })
    })
  })

  const output = await readFile(join(cwd, 'dist/index.js'), 'utf-8')

  assert.match(output, /import .* from "react"/)
  assert.match(output, /\.createElement\('div'\)/)
  assert.doesNotMatch(output, /require\(["']react["']\)/)
})

test('should preserve native import.meta in bundled workspace code', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'code-service-webpack-config-'))

  await mkdir(join(cwd, 'src'))
  await writeFile(join(cwd, 'package.json'), JSON.stringify({ type: 'module' }))
  await writeFile(
    join(cwd, 'src/index.ts'),
    `export const resolved = import.meta.resolve('node:path')\n`
  )

  const config = await createConfig(cwd)

  const compiler = webpack(config)

  await new Promise<void>((resolve, reject) => {
    compiler.run((error, stats) => {
      compiler.close((closeError) => {
        if (error || closeError) {
          reject(error || closeError)
        } else if (stats?.hasErrors()) {
          reject(new Error(stats.toString({ all: false, errors: true })))
        } else {
          resolve()
        }
      })
    })
  })

  const output = await readFile(join(cwd, 'dist/index.js'), 'utf-8')

  assert.match(output, /import\.meta\.resolve\(['"]node:path['"]\)/)
  assert.doesNotMatch(output, /\{\}\.resolve\(['"]node:path['"]\)/)
})

for (const standalone of [false, true]) {
  const mode = standalone ? 'standalone' : 'regular'

  test(`${mode} bundle loads when a bundled module declares Node helper names`, async (context) => {
    const cwd = await mkdtemp(join(tmpdir(), 'raijin-service-banner-'))
    context.after(async () => rm(cwd, { force: true, recursive: true }))
    await mkdir(join(cwd, 'src'))
    await writeFile(join(cwd, 'package.json'), JSON.stringify({ type: 'module' }))
    await writeFile(
      join(cwd, 'src/dependency.js'),
      `import * as url from 'node:url'
import * as module from 'node:module'
const fileURLToPath = url.fileURLToPath
const createRequire = module.createRequire
const raijinCreateRequire = 'bundled'
const raijinCreateRequir\\u{65}_ = 'escaped'
export { fileURLToPath, createRequire, raijinCreateRequire, raijinCreateRequire_ }
`
    )
    await writeFile(
      join(cwd, 'src/index.ts'),
      `import { fileURLToPath, createRequire, raijinCreateRequire, raijinCreateRequire_ } from './dependency.js'
export const result = [
  typeof fileURLToPath,
  typeof createRequire,
  raijinCreateRequire,
  raijinCreateRequire_,
  typeof require('node:path').join,
  __filename === import.meta.filename,
]
`
    )

    const config = await createConfig(cwd, 'production', standalone)
    const compiler = webpack(config)

    await new Promise<void>((resolve, reject) => {
      compiler.run((error, stats) => {
        compiler.close((closeError) => {
          if (error || closeError) {
            reject(error || closeError)
          } else if (stats?.hasErrors()) {
            reject(new Error(stats.toString({ all: false, errors: true })))
          } else {
            resolve()
          }
        })
      })
    })

    const entry = pathToFileURL(join(cwd, 'dist/index.js'))
    const { result } = (await import(entry.href)) as { result: Array<string | boolean> }

    assert.deepEqual(result, ['function', 'function', 'bundled', 'escaped', 'function', true])
  })
}

test('standalone build emits distinct assets with the same source filename', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'code-service-webpack-assets-'))

  await mkdir(join(cwd, 'src/one'), { recursive: true })
  await mkdir(join(cwd, 'src/two'), { recursive: true })
  await writeFile(join(cwd, 'package.json'), JSON.stringify({ type: 'module' }))
  await writeFile(join(cwd, 'src/one/logo.svg'), '<svg>one</svg>')
  await writeFile(join(cwd, 'src/two/logo.svg'), '<svg>two</svg>')
  await writeFile(
    join(cwd, 'src/index.ts'),
    `import first from './one/logo.svg'
import second from './two/logo.svg'

export const logos = [first, second]
`
  )

  const compiler = webpack(await createConfig(cwd, 'production', true))

  await new Promise<void>((resolve, reject) => {
    compiler.run((error, stats) => {
      compiler.close((closeError) => {
        if (error || closeError) {
          reject(error || closeError)
        } else if (stats?.hasErrors()) {
          reject(new Error(stats.toString({ all: false, errors: true })))
        } else {
          resolve()
        }
      })
    })
  })

  const files = await readdir(join(cwd, 'dist/assets'))

  assert.equal(files.length, 2)
  assert.deepEqual(
    (
      await Promise.all(files.map((file) => readFile(join(cwd, 'dist/assets', file), 'utf-8')))
    ).sort(),
    ['<svg>one</svg>', '<svg>two</svg>']
  )
})
