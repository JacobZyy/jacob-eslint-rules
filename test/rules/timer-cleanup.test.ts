import { describe, expect, it } from 'vitest'
import { lintRules } from './support'

const TIMER_CLEANUP_RULE = 'jacob/test-no-uncleaned-timers'

function lintTimers(code: string) {
  return lintRules(code, 'timers.test.ts', { [TIMER_CLEANUP_RULE]: 'error' })
}

describe('test-no-uncleaned-timers', () => {
  it.each([
    ['top-level afterEach', 'vi.useFakeTimers()\nafterEach(() => { vi.useRealTimers() })'],
    ['top-level afterAll for a nested suite', 'describe("suite", () => { vi.setSystemTime(new Date()) })\nafterAll(() => vi.useRealTimers())'],
    ['afterAll in the same suite', 'describe("suite", () => {\n  afterAll(function () { vi.useRealTimers() })\n  it("case", () => { vi.useFakeTimers({ toFake: ["setTimeout"] }) })\n})'],
    ['afterEach in an enclosing suite', 'describe.only("outer", () => {\n  afterEach(async () => vi.useRealTimers())\n  describe.each([1, 2])("inner", () => { vi.setSystemTime(new Date()) })\n})'],
    ['afterEach in a parameterized suite', 'describe.for([1, 2])("suite", () => {\n  beforeEach(() => vi.useFakeTimers())\n  afterEach(() => vi.useRealTimers())\n})'],
    ['unrelated timer calls', 'clock.useFakeTimers()\nvi.getRealSystemTime()\n// vi.setSystemTime(new Date())'],
  ])('allows %s', (_, code) => {
    expect(lintTimers(code)).toEqual([])
  })

  it.each([
    [
      'both timer APIs without cleanup',
      'vi.useFakeTimers()\nvi.setSystemTime(new Date())',
      [1, 2],
    ],
    [
      'restoration outside a hook',
      'vi.useFakeTimers()\nvi.useRealTimers()',
      [1],
    ],
    [
      'a hook that clears only pending timers',
      'vi.useFakeTimers()\nafterEach(() => vi.clearAllTimers())',
      [1],
    ],
    [
      'a restoration called before registration',
      'vi.useFakeTimers()\nafterEach(vi.useRealTimers())',
      [1],
    ],
    [
      'a restoration in an uncalled function',
      'vi.useFakeTimers()\nafterAll(() => { const restore = () => vi.useRealTimers() })',
      [1],
    ],
    [
      'a hook registered in a test callback',
      'vi.useFakeTimers()\nit("case", () => { afterEach(() => vi.useRealTimers()) })',
      [1],
    ],
    [
      'a hook in a sibling suite',
      'describe("clean", () => {\n  vi.useFakeTimers()\n  afterEach(() => vi.useRealTimers())\n})\ndescribe("unclean", () => {\n  vi.useFakeTimers()\n})',
      [6],
    ],
    [
      'a hook in a child suite',
      'describe("outer", () => {\n  vi.setSystemTime(new Date())\n  describe("inner", () => { afterAll(() => vi.useRealTimers()) })\n})',
      [2],
    ],
    [
      'a nested hook for file scope',
      'vi.useFakeTimers()\ndescribe("inner", () => { afterAll(() => vi.useRealTimers()) })',
      [1],
    ],
  ])('reports %s', (_, code, lines) => {
    expect(lintTimers(code)).toEqual(lines.map(line => expect.objectContaining({
      line,
      message: expect.stringContaining('afterEach(() => { vi.useRealTimers() })'),
      messageId: 'missingTimerCleanup',
      ruleId: TIMER_CLEANUP_RULE,
    })))
  })
})
