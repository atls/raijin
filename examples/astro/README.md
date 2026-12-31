# Astro production artifacts

Run from the Raijin repository root on a POSIX host with Node.js 24, npm,
Yarn 4.18, Python 3 and the system libraries needed by headless Chromium.
Keep loopback ports 4371 and 4372 free. The first run downloads the locked
packages and Playwright's browser.

```sh
sh examples/astro/verify.sh node-modules
sh examples/astro/verify.sh pnp
```

Each command creates a disposable Yarn project with the repository's yarn.js
and the matching published Raijin dependency. The site and shared package
are separate workspaces. The same application exercises both output modes
through yarn workspace @example/site astro build. OUTPUT selects the mode
in the site's Astro configuration. Both builds use site/output.

## What to ship

- **Static** — serve the contents of output as the document root. The test
  uses Python's static file server on loopback. A static host needs no Node
  dependencies. The page and status.json are generated at build time.
- **Node standalone** — keep output/client and output/server together. Copy
  the site's package manifest without devDependencies and the runtime
  package-lock.json next to output. Run npm ci --omit=dev on the target
  platform, then npm start with NODE_ENV=production, HOST and PORT set.
  The start script runs the official Node adapter's output/server/entry.mjs.
  The test uses 127.0.0.1 and port 4372.

The Vite SSR configuration bundles the shared workspace and framework code.
React, React DOM and sharp remain runtime dependencies. The build linker
and the deployment install are independent. Both Node deployments use npm.
Astro includes source paths in generated server metadata. The test moves
the source tree away before starting either server and rejects symlinks in
both outputs. No source directory or build-time dependency tree is shipped.

## Acceptance

The browser reads the shared workspace title, loads the SVG and clicks
the hydrated React counter from 0 to 1. Two different query values must
reach the server-rendered page and the JSON endpoint. A static response
cannot satisfy that check.

The harness also checks that the build fails without the shared entry point
and the Node entry point fails without its runtime dependencies. Each browser
suite temporarily removes the emitted counter module. Its URL must return
404 and the server-rendered button must remain inactive.

Verified with Astro 6.4.8, @astrojs/node 10.1.4, @astrojs/react 5.0.7,
React and React DOM 19.2.3, Node 24.20.0 and Yarn 4.18.0 on macOS arm64.
These checks cover this combination only. They do not establish Astro 7
compatibility or production support for other adapters.
