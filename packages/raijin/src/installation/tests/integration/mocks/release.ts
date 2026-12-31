import type { RunRaijinInitializerOptions }       from '../../../../initializer/input.js'

import { createSha256Digest }                     from '../../../../runtime/release.js'
import { readYarnCommand }                        from '../../../../yarn/command.js'
import { runYarnCommand as runNativeYarnCommand } from '../../../../yarn/command.js'

export const createRelease = (
  version: string,
  packageManager: string,
  runtime: Buffer,
  archive: string
) => {
  const releaseFixture = {
    assetName: 'yarn.js',
    assetUrl: `https://github.com/atls/raijin/releases/download/%40atls%2Fraijin%40${version}/yarn.js`,
    packageIntegrity: 'sha512-YWJjZA==',
    packageManager,
    packageName: '@atls/raijin',
    sha256: createSha256Digest(runtime),
    sourceRevision: 'a'.repeat(40),
    tagName: `@atls/raijin@${version}`,
    version,
  }

  const initializerOptions = (cwd: string): RunRaijinInitializerOptions => {
    const fetchImpl = (async (input: Request | URL | string) => {
      const url = input instanceof Request ? input.url : String(input)

      if (url.startsWith('https://registry.npmjs.org/')) {
        return Response.json({
          name: releaseFixture.packageName,
          'dist-tags': { latest: releaseFixture.version },
          versions: {
            [releaseFixture.version]: {
              name: releaseFixture.packageName,
              version: releaseFixture.version,
              gitHead: releaseFixture.sourceRevision,
              dist: { integrity: releaseFixture.packageIntegrity },
            },
          },
        })
      }

      if (url.includes('/releases/tags/')) {
        return Response.json({
          tag_name: releaseFixture.tagName,
          draft: false,
          prerelease: false,
          assets: [
            {
              name: releaseFixture.assetName,
              state: 'uploaded',
              digest: `sha256:${releaseFixture.sha256}`,
              browser_download_url: releaseFixture.assetUrl,
            },
          ],
        })
      }

      if (url.includes('/commits/')) {
        return Response.json({ sha: releaseFixture.sourceRevision })
      }

      if (url.includes('/contents/package.json')) {
        return Response.json({ packageManager: releaseFixture.packageManager })
      }

      return new Response(new Uint8Array(runtime))
    }) as typeof fetch
    const runYarnCommand: NonNullable<RunRaijinInitializerOptions['runYarnCommand']> = async (
      args,
      commandCwd,
      commandOptions
    ) => {
      const command =
        args[0] === 'add' || args[0] === 'up'
          ? ['add', '--prefer-dev', `@atls/raijin@file:${archive}`]
          : args

      await runNativeYarnCommand(command, commandCwd, commandOptions)
    }
    return {
      cwd,
      fetchImpl,
      queryYarnPackage: async () => ({
        name: releaseFixture.packageName,
        version: releaseFixture.version,
        gitHead: releaseFixture.sourceRevision,
        dist: { integrity: releaseFixture.packageIntegrity },
      }),
      readYarnCommand,
      runYarnCommand,
    }
  }
  return { releaseFixture, initializerOptions }
}
