import { Linter } from 'eslint'
import { expect, it } from 'vitest'
import pkg from '../package.json'
import plugin, * as entry from '../src'
import { extendVueMacroOrder } from '../src/vue'

it('exports 15 standalone rules and a separate Vue wrapper', () => {
  expect(plugin).toBe(entry.plugin)
  expect(plugin.meta).toEqual({ name: pkg.name, version: pkg.version })
  expect(plugin.rules).toBe(entry.rules)
  expect(Object.keys(entry.rules)).toHaveLength(15)
  expect(extendVueMacroOrder).toBeTypeOf('function')
  for (const [id, rule] of Object.entries(entry.rules)) {
    expect(Object.values(entry)).toContain(rule)
    const type = ['no-string-constructor', 'no-multiline-ternary-branch'].includes(id) ? 'suggestion' : 'problem'
    expect(rule.meta?.type).toBe(id === 'if-newline-curly' ? 'layout' : type)
  }
})

it('composes flat presets and limits test checks to tests', () => {
  const linter = new Linter()
  const { configs } = plugin
  expect(Object.keys(configs).sort()).toEqual(['aiHook', 'recommended', 'style', 'test', 'ts'])
  const all = Object.values(configs)
  expect(linter.verify('String(x)', all, { filename: 'example.test.js' })).toMatchObject([{ ruleId: 'jacob/no-string-constructor', severity: 2 }])
  expect(linter.verify('String(x)', configs.recommended)).toEqual([])
  const timers = 'jacob/test-no-uncleaned-timers'
  expect(linter.verify('vi.useFakeTimers()', all, { filename: 'example.js' }).map(m => m.ruleId)).not.toContain(timers)
  expect(linter.verify('vi.useFakeTimers()', all, { filename: 'example.test.js' }).map(m => m.ruleId)).toContain(timers)
})
