import type { TestFileBudgetOptions } from '../../src/rules/test-file-budget'
import { describe, expect, it } from 'vitest'
import { lintRules } from './support'

const FILE_BUDGET_RULE = 'jacob/test-file-budget'

function lintBudget(code: string, filename = 'logic.test.ts', options?: TestFileBudgetOptions) {
  return lintRules(code, filename, {
    [FILE_BUDGET_RULE]: options
      ? ['error', options]
      : 'error',
  })
}

function lineError(lines: number, maxLines: number) {
  return expect.objectContaining({
    message: expect.stringContaining(`${lines} 行有效代码，上限为 ${maxLines} 行`),
    messageId: 'tooManyLines',
    ruleId: FILE_BUDGET_RULE,
  })
}

function caseError(cases: number, maxCases: number) {
  return expect.objectContaining({
    message: expect.stringContaining(`${cases} 条用例，上限为 ${maxCases} 条`),
    messageId: 'tooManyCases',
    ruleId: FILE_BUDGET_RULE,
  })
}

describe('test-file-budget', () => {
  it.each([
    { filename: 'Page.test.tsx', maxCases: 18, maxLines: 600 },
    { filename: 'Page.spec.jsx', maxCases: 18, maxLines: 600 },
    { filename: 'Page.SPEC.MTSX', maxCases: 18, maxLines: 600 },
    { filename: 'Page.test.cjsx', maxCases: 18, maxLines: 600 },
    { filename: 'logic.test.ts', maxCases: 40, maxLines: 1000 },
    { filename: 'logic.spec.mts', maxCases: 40, maxLines: 1000 },
    { filename: 'logic.test.js', maxCases: 40, maxLines: 1000 },
  ])('enforces the default budget at the boundary for $filename', ({ filename, maxCases, maxLines }) => {
    const cases = Array.from({ length: maxCases }, (_, index) => `it('case ${index}', runCase)`).join('\n')
    const code = 'prepare()\n'.repeat(maxLines - maxCases) + cases

    expect(lintBudget(code, filename)).toEqual([])
    expect(lintBudget(`${code}\ntest('over the budget', runCase)`, filename)).toEqual([
      lineError(maxLines + 1, maxLines),
      caseError(maxCases + 1, maxCases),
    ])
  })

  it('counts nonblank code lines including code next to comments and multiline literals', () => {
    const code = [
      '#!/usr/bin/env node',
      '// comment only',
      '   ',
      '/* A block comment',
      ' * continued',
      ' */',
      '/* comment */ /* another */',
      'const value = 1 // trailing comment',
      'const template = `title',
      '// text inside a literal',
      '   ',
      '`',
      '/* another block',
      ' */ it("one case", runCase) /* trailing block comment */',
    ].join('\n')

    expect(lintBudget(code, 'logic.test.ts', { logicMaxLines: 5 })).toEqual([])
    expect(lintBudget(code, 'logic.test.ts', { logicMaxLines: 4 })).toEqual([
      lineError(5, 4),
    ])
  })

  it('uses the four independent option overrides and provides split guidance', () => {
    const options = {
      componentMaxCases: 2,
      componentMaxLines: 3,
      logicMaxCases: 3,
      logicMaxLines: 4,
    }
    const filename = 'Page.test.tsx'
    const code = 'prepare()\nit(\'a\', runCase)\ntest(\'b\', runCase)\nit(\'c\', runCase)'

    const messages = lintBudget(code, filename, options)
    expect(messages).toEqual([
      lineError(4, 3),
      caseError(3, 2),
    ])
    for (const { message } of messages) {
      expect(message).toContain('tests/unit/<page>/')
      expect(message).toContain('按 Tab、弹窗或子域拆分')
      expect(message).toContain('共享 helper 和 fixture 抽到 support 文件')
      expect(message).toContain('纯逻辑下沉至 *.test.ts')
    }
    expect(lintBudget(code, 'logic.test.ts', options)).toEqual([])
    expect(lintBudget(`${code}\nit('d', runCase)`, 'logic.test.ts', options)).toEqual([
      lineError(5, 4),
      caseError(4, 3),
    ])
  })

  it.each([
    'it("case", runCase)',
    'test("case", runCase)',
    'it.only("case", runCase)',
    'it.skip("case", runCase)',
    'it.concurrent("case", runCase)',
    'it.sequential("case", runCase)',
    'it.fails("case", runCase)',
    'test.todo("case")',
    'test.concurrent.fails("case", runCase)',
    'test["skip"]("case", runCase)',
    'test.skipIf(condition)("case", runCase)',
    'it.runIf(condition).concurrent("case", runCase)',
  ])('counts one case for %s', (code) => {
    expect(lintBudget(code, 'logic.test.ts', { logicMaxCases: 0 })).toEqual([
      caseError(1, 0),
    ])
  })

  it.each([
    ['it.each([[1], [2], [3]])("row", runCase)', 3],
    ['test.for([first, second] as const)("row", runCase)', 2],
    ['test.each(Object.entries({ a: 1, b: 2, c: 3 }))("row", runCase)', 3],
    ['it.for(Object.values({ a: 1, b: 2 } as const))("row", runCase)', 2],
    ['test.concurrent.each(Object.keys({ a: 1, b: 2, c: 3 }))("row", runCase)', 3],
    ['test.skipIf(condition).for([1, 2])("row", runCase)', 2],
    ['test.for([1, , ...[3, , 5]])("row", runCase)', 4],
    ['it.for(Object.keys({ ...{ a: 1, b: 2 }, ["a"]: 3, __proto__: null, c: 4 }))("row", runCase)', 3],
  ])('counts the static rows in %s', (code, rows) => {
    expect(lintBudget(code, 'logic.test.ts', { logicMaxCases: rows })).toEqual([])
    expect(lintBudget(code, 'logic.test.ts', { logicMaxCases: rows - 1 })).toEqual([
      caseError(rows, rows - 1),
    ])
  })

  it.each([
    'const rows = [[1], [2]]\nit.each(rows)("row", runCase)',
    'it.for(Object.entries(rows))("row", runCase)',
    'test.each([...rows, 1, 2])("row", runCase)',
    'test.for(Object.values({ ...rows, a: 1, b: 2 }))("row", runCase)',
    'test.for(Object.keys({ [key]: 0, a: 1, b: 2 }))("row", runCase)',
    `it.each\`a | b\n\${1} | \${2}\`("row", runCase)`,
  ])('counts a single case when the table size is unknown for %s', (code) => {
    expect(lintBudget(code, 'logic.test.ts', { logicMaxCases: 1 })).toEqual([])
    expect(lintBudget(code, 'logic.test.ts', { logicMaxCases: 0 })).toEqual([
      caseError(1, 0),
    ])
  })

  it('counts zero for empty tables, uninvoked factories, and other APIs', () => {
    const code = [
      'it.each([])("empty", runCase)',
      'test.for(Object.entries({}))("empty", runCase)',
      'const registerCases = it.each([1, 2])',
      'const enabledTest = test.runIf(condition)',
      'const extendedTest = test.extend({})',
      'test.beforeEach(setup)',
      'other.test("unrelated", runCase)',
      'describe("suite", setup)',
    ].join('\n')
    expect(lintBudget(code, 'logic.test.ts', { logicMaxCases: 0 })).toEqual([])
  })
})
