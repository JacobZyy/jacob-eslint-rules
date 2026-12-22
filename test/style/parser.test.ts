import type { Rule } from 'eslint'
import { Linter } from 'eslint'
import scss from 'postcss-scss'
import { expect, it, vi } from 'vitest'
import * as vueParser from 'vue-eslint-parser'
import { getParsedStyleBlocks, plainParser } from '../../src/style'

function parse(filename: string, text: string) {
  const results: ReturnType<typeof getParsedStyleBlocks>[] = []
  const rule: Rule.RuleModule = {
    create(context) {
      results.push(getParsedStyleBlocks(context))
      return {}
    },
  }
  const messages = new Linter().verify(text, [{
    files: ['**/*.*'],
    languageOptions: { parser: filename.endsWith('.vue') ? vueParser : plainParser },
    plugins: { test: { rules: { first: rule, second: rule } } },
    rules: { 'test/first': 'error', 'test/second': 'error' },
  }], { filename })
  expect(messages).toEqual([])
  expect(results).toHaveLength(2)
  expect(results[0]).toBe(results[1])
  return results[0]
}

it('spans the entire input including empty trailing lines', () => {
  expect(plainParser.parse('a\r\nb\n')).toMatchObject({
    type: 'Program',
    range: [0, 5],
    loc: { start: { line: 1, column: 0 }, end: { line: 3, column: 0 } },
  })
})

it.each([
  ['css', '/* comment */'],
  ['pcss', '// comment'],
  ['scss', '$color: red;'],
  ['less', '@color: red;'],
])('maps standalone %s rules', (lang, prefix) => {
  const rule = '.a { color: red }'
  const text = `${prefix}\r\n  ${rule}`
  const [block] = parse(`file.${lang}`, text)
  expect(block.lang).toBe(lang)
  const node = block.root.last!
  expect(node.type).toBe('rule')
  expect(block.getRange(node)).toEqual([text.indexOf(rule), text.length])
  expect(block.getLoc(node)).toEqual({
    start: { line: 2, column: 2 },
    end: { line: 2, column: 2 + rule.length },
  })
})

it('maps inline styles without a template', () => {
  const [block] = parse('App.vue', '<style scoped> .a{}</style>')
  expect(block.lang).toBe('css')
  expect(block.getLoc(block.root.first!)).toEqual({
    start: { line: 1, column: 15 },
    end: { line: 1, column: 19 },
  })
})

it('selects top-level supported blocks and preserves CRLF and UTF-16 offsets', () => {
  const text = [
    '<template><div>🌿</div></template>',
    '<script>const s = "<style>ignored{}</style>"</script>',
    '<style lang="scss" scoped>  .a{}</style>',
    '<style lang="stylus">ignored</style>',
    '<style lang=less>',
    '  .b{}</style>',
  ].join('\r\n')
  const blocks = parse('App.vue', text)
  expect(blocks.map(b => b.lang)).toEqual(['scss', 'less'])
  for (const [i, block] of blocks.entries()) {
    const node = block.root.first!
    const start = text.indexOf(i ? '.b' : '.a')
    expect(block.getRange(node)).toEqual([start, start + 4])
    expect(block.getLoc(node).start).toEqual(i ? { line: 6, column: 2 } : { line: 3, column: 28 })
  }
})

it('parses once per SourceCode across two rules, even on failure', () => {
  const spy = vi.spyOn(scss, 'parse')
  try {
    parse('a.scss', '.a{}')
    expect(spy).toHaveBeenCalledTimes(1)
    expect(parse('a.scss', '.a{')).toEqual([])
    expect(spy).toHaveBeenCalledTimes(2)
  }
  finally {
    spy.mockRestore()
  }
})

it('skips only broken blocks', () => {
  const blocks = parse('App.vue', '<style>.bad{</style><style>.ok{}</style>')
  expect(blocks.map(b => b.text)).toEqual(['.ok{}'])
})
