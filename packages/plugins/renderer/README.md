# Next.js lifecycle

Run the Next.js CLI declared by the selected workspace through Raijin's Yarn
execution environment:

```sh
yarn renderer dev --hostname 127.0.0.1 --port 3000
yarn renderer build
yarn renderer start --hostname 127.0.0.1 --port 3000
```

Commands use the selected workspace as Next's project directory. An explicit
directory and other Next CLI arguments are forwarded unchanged. Configuration,
environment files, static assets and build output remain owned by Next.js.
Production start uses the ordinary Next build output; no standalone directory or
Raijin entrypoint is generated.

Under Yarn PnP, build and dev pass Next's documented
[`--webpack` option](https://nextjs.org/docs/app/api-reference/cli/next). Raijin
does not change the project's Yarn unplug settings and preserves the Next CLI
exit status.

When Next.js and Raijin share one Yarn project, declare `"type": "module"` in
the root `package.json` before connecting Raijin. This sets the [Node.js package
scope](https://nodejs.org/api/packages.html#type) for `.js` files. In a
monorepo, keep the application's `tsconfig.json` separate from the root
TypeScript project. Raijin does not edit Next application sources.

Next owns its internal development-server workers; renderer adds no second
supervisor. Normal CLI cancellation with SIGINT or SIGTERM shut down the tested
server and released its port. Force-killing an internal worker is not the
supported stop path.

The former renderer-specific tunnel and certificate-path options are removed.
Use Next's public options for supported development-server behavior. UI-library
and CSS-tooling compatibility is tracked separately in
[the UI/CSS integration task](https://github.com/atls/raijin/issues/973).

# Native Astro CLI

Install Astro in the application workspace. Add @astrojs/check and TypeScript
there for diagnostics. Run the [Astro CLI](https://docs.astro.build/en/reference/cli-reference/)
through Yarn from the application directory:

```sh
yarn astro dev --host 127.0.0.1 --port 4321
yarn astro sync
yarn astro check
yarn astro build
yarn astro preview
```

From the repository root, yarn workspace site astro build --config custom.mjs
uses the site workspace and its custom configuration. Astro owns configuration,
generated files, HMR and output. Preview serves a local build for verification
only. Use the deployment method for the chosen output in production.

Raijin leaves the entire astro command to Yarn. A workspace script named astro
takes precedence over the local binary, including for info, add and help.
Use [yarn run -B astro build](https://yarnpkg.com/cli/run) to select the binary
explicitly. The renderer commands above continue to target Next.js.

## Tested command scope

The integration test creates two applications, a workspace with an astro
script and a workspace without Astro. It exercises Astro 6.4.8, @astrojs/check
0.9.12 and TypeScript 5.9.3 with Node 24.20.0 and Yarn 4.18.0 on PnP and
node-modules. From the Raijin repository root, run
yarn test integration packages/plugins/renderer.
On POSIX systems the test sends Ctrl+C to the foreground process group and
SIGTERM to Yarn. It verifies that each port can be bound again.
In agent environments that select background execution, set
ASTRO_DEV_BACKGROUND=0 and ASTRO_PREVIEW_BACKGROUND=0 for foreground testing.

Astro 7.5.2 also passed the five commands with node-modules in a separate
workspace. Under PnP the same version failed to resolve astro:toolbar:internal
during sync, build and check, including a direct Yarn binary build. Use
node-modules for this version.

These results cover the CLI only. Common verification, production artifacts
and the first application migration are tracked in the
[Astro support contract](https://github.com/atls/raijin/issues/724).
