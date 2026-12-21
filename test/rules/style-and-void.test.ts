import { expect, it } from 'vitest'
import { rules } from '../../src'
import { fix, ruleIds } from './support'

it('wraps a same-line if body including its trailing comment', () => {
  expect(rules['if-newline-curly'].meta).toMatchObject({ type: 'layout', fixable: 'code' })
  expect(fix('if (ok) run() // now', 'if-newline-curly')).toMatchObject({
    output: 'if (ok) {\nrun() // now\n}',
    messages: [],
  })
  expect(fix('if (ok)\n  run()', 'if-newline-curly').fixed).toBe(false)
})

it('checks the span of each ternary branch independently', () => {
  const name = 'jacob/no-multiline-ternary-branch'
  expect(ruleIds('ok ? run(\n1) : b')).toContain(name)
  expect(ruleIds('ok ? a : [\n1]')).toContain(name)
  expect(ruleIds('ok\n ? a\n : b')).not.toContain(name)
})

it.each([
  ['function run(): void {}', 'function run() {}'],
  ['const run = (): void => {}', 'const run = () => {}'],
  ['const run = function (): void {}', 'const run = function () {}'],
  ['class C { run(): void {} }', 'class C { run() {} }'],
])('removes only the annotation in %s', (code, output) => {
  expect(fix(code, 'no-explicit-void-return')).toMatchObject({ fixed: true, output, messages: [] })
})

it.each([
  'const run = (): void => save()',
  'const run = (): void => Promise.resolve(1)',
  'function run() /* keep */: void {}',
  'function run(): /* keep */ void {}',
])('reports without rewriting %s', (code) => {
  expect(fix(code, 'no-explicit-void-return')).toMatchObject({
    fixed: false,
    output: code,
    messages: [{ messageId: 'noExplicitVoidReturn' }],
  })
})
