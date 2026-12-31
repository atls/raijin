#!/bin/sh
set -eu

cd "$(dirname "$0")"
case "${1:-}" in
  pnp|node-modules) linker=$1 ;;
  *) echo "Usage: sh verify.sh pnp|node-modules" >&2; exit 2 ;;
esac

root=$(mktemp -d)
trap 'node -e "require(\"node:fs\").rmSync(process.argv[1], {recursive:true})" "$root"' EXIT
export ASTRO_TELEMETRY_DISABLED=1
unset NODE_OPTIONS NODE_PATH INIT_CWD PROJECT_CWD YARN_IGNORE_PATH YARN_YARN_PATH

mkdir -p "$root/source/.yarn/releases" "$root/server"
cp ../../.yarn/releases/yarn.js "$root/source/.yarn/releases/"
cp -R package.json yarn.lock tsconfig.json shared site "$root/source/"
mkdir "$root/tests"
cp tests/*.mjs tests/package*.json "$root/tests/"
cp runtime/package-lock.json "$root/server/"
cd "$root/source"
printf 'nodeLinker: %s\npnpEnableEsmLoader: true\nyarnPath: .yarn/releases/yarn.js\n' "$linker" > .yarnrc.yml
yarn install --immutable

OUTPUT=static yarn workspace @example/site astro build
mv site/output ../static
OUTPUT=server yarn workspace @example/site astro build
mv site/output ../server/output
node --input-type=module -e '
  import { writeFile } from "node:fs/promises"
  import site from "./site/package.json" with { type: "json" }
  const { devDependencies, ...runtime } = site
  await writeFile("../server/package.json", JSON.stringify(runtime))
'

mv shared/index.js shared/index.disabled
if OUTPUT=server yarn workspace @example/site astro build > ../missing-shared.log 2>&1; then
  echo 'Unexpected build success without the shared entry point' >&2
  exit 1
fi
grep -F '@example/shared' ../missing-shared.log

cd "$root"
mv source disconnected
test -z "$(find static server/output -type l -print)"
cd server
node --input-type=module -e '
  import assert from "node:assert/strict"
  import { spawnSync } from "node:child_process"
  const result = spawnSync(process.execPath, ["output/server/entry.mjs"], {
    encoding: "utf8", timeout: 5000, env: { ...process.env, HOST: "127.0.0.1", PORT: "0" }
  })
  assert.equal(result.status, 1)
  assert.match(result.stderr, /ERR_MODULE_NOT_FOUND.*react/)
'
npm ci --omit=dev --no-audit --no-fund
cd ../tests
npm ci --no-audit --no-fund
./node_modules/.bin/playwright install chromium --only-shell
./node_modules/.bin/playwright test
