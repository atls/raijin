import { eslintconfig } from '@atls/raijin/eslint'

import manifest from './package.json' with { type: 'json' }

export default [
  ...eslintconfig,
  {
    settings: { node: { version: manifest.engines.node } },
  },
]
