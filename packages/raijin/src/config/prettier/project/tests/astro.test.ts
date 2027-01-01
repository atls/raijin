import assert                     from 'node:assert/strict'
import { test }                   from 'node:test'
import { fileURLToPath }          from 'node:url'

import { format }                 from 'prettier'

import { resolvePrettierProject } from '../project.js'
import { embeddedSource }         from './fixtures/astro.js'

const render = async (source: string, extension: string) => {
  const filepath = fileURLToPath(new URL(`./sample.${extension}`, import.meta.url))
  const config = await resolvePrettierProject({ filepath })
  return format(source, { ...config, filepath })
}

for (const block of ['frontmatter', 'script'] as const) {
  test(`applies TypeScript formatting to Astro ${block} and preserves markup`, async () => {
    const expected = await render(embeddedSource, 'ts')
    const wrap = (source: string) =>
      block === 'frontmatter'
        ? `---\n${source}---\n\n<p>Hello</p>\n`
        : `<p>Hello</p>\n<script>\n${source.replace(/^(?=.)/gmu, '  ')}</script>\n`
    const output = await render(wrap(embeddedSource), 'astro')

    assert.equal(output, wrap(expected))
    assert.equal(await render(output, 'astro'), output)
    assert.match(output, /import +'.\/reset'.*import +'.\/theme'/su)
  })
}

test('leaves inline scripts and JSON to the Astro printer', async () => {
  const source = `<script is:inline>import { a, b } from './keep'</script>
<script type="application/json">{"values":[1,2]}</script>`
  const output = await render(source, 'astro')
  assert.match(output, /import \{ a, b \} from/u)
  assert.match(output, /"values": \[1, 2\]/u)
  assert.equal(await render(output, 'astro'), output)
})
