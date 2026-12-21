import type { Rule } from 'eslint'
import type { AstLikeNode } from '../utils/ast-utils'
import { asAstLike, unwrapAst } from '../utils/ast-utils'

type TestCallee = Parameters<NonNullable<Rule.RuleListener['CallExpression']>>[0]['callee']

export interface TestFileBudgetOptions {
  componentMaxCases?: number
  componentMaxLines?: number
  logicMaxCases?: number
  logicMaxLines?: number
}

const COMPONENT_TEST_FILE = /\.(?:test|spec)\.[cm]?[jt]sx$/i
const TEST_MODIFIERS = new Set([
  'only',
  'skip',
  'concurrent',
  'sequential',
  'fails',
  'todo',
])
const OBJECT_TABLE_METHODS = new Set(['entries', 'values', 'keys'])
const SPLIT_GUIDANCE = '请将单文件页面单测移入同名目录（如 tests/unit/<page>/），按 Tab、弹窗或子域拆分。将共享 helper 和 fixture 抽到 support 文件，纯逻辑下沉至 *.test.ts。'

function countEffectiveLines(sourceCode: Rule.RuleContext['sourceCode']): number {
  // 使用 token 定位代码行，保留带行尾注释的代码和多行字符串内容。
  const codeLines = new Set<number>()
  for (const { loc: { end, start } } of sourceCode.ast.tokens) {
    const lastLine = end.column === 0
      ? end.line - 1
      : end.line
    for (let line = start.line; line <= lastLine; line++) {
      if (sourceCode.lines[line - 1].trim())
        codeLines.add(line)
    }
  }
  return codeLines.size
}

function unwrapExpression(value: unknown): AstLikeNode | null {
  const node = asAstLike(value)
  return node && unwrapAst(node, { ts: true })
}

function readPropertyName(expression: unknown, computed: boolean): string | undefined {
  const key = unwrapExpression(expression)
  if (key?.type === 'Identifier' && !computed && typeof key.name === 'string')
    return key.name
  if (key?.type !== 'Literal')
    return

  const { value } = key
  if (value === null)
    return 'null'
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint')
    return `${value}`
}

function countArrayRows(array: AstLikeNode | null, countHoles = false): number | undefined {
  if (array?.type !== 'ArrayExpression' || !Array.isArray(array.elements))
    return

  let rows = 0
  for (const element of array.elements) {
    const row = asAstLike(element)
    if (row?.type === 'SpreadElement') {
      // Vitest 跳过稀疏数组的空槽，展开运算会将空槽变为 undefined 元素。
      const spreadRows = countArrayRows(unwrapExpression(row.argument), true)
      if (spreadRows === undefined)
        return
      rows += spreadRows
      continue
    }
    if (element !== null || countHoles)
      rows++
  }
  return rows
}

function collectObjectKeys(object: AstLikeNode | null, keys: Set<string>): boolean {
  if (object?.type !== 'ObjectExpression' || !Array.isArray(object.properties))
    return false

  for (const entry of object.properties) {
    const property = asAstLike(entry)
    if (property?.type === 'SpreadElement') {
      if (!collectObjectKeys(unwrapExpression(property.argument), keys))
        return false
      continue
    }
    if (property?.type !== 'Property')
      return false

    const computed = property.computed === true
    const key = readPropertyName(property.key, computed)
    if (key === undefined)
      return false

    // 字面量中的 __proto__ 原型设置器不会生成 Object.entries 等枚举的自有键。
    const isPrototypeSetter = key === '__proto__' && property.kind === 'init' && !computed && !property.method && !property.shorthand
    if (!isPrototypeSetter)
      keys.add(key)
  }
  return true
}

function countTableRows(expression: unknown): number | undefined {
  const table = unwrapExpression(expression)
  if (table?.type === 'ArrayExpression')
    return countArrayRows(table)
  if (table?.type !== 'CallExpression' || !Array.isArray(table.arguments))
    return

  const callee = asAstLike(table.callee)
  if (callee?.type !== 'MemberExpression')
    return
  const object = asAstLike(callee.object)
  if (object?.type !== 'Identifier' || object.name !== 'Object')
    return
  const method = readPropertyName(callee.property, callee.computed === true)
  if (method === undefined || !OBJECT_TABLE_METHODS.has(method))
    return

  const keys = new Set<string>()
  if (collectObjectKeys(unwrapExpression(table.arguments[0]), keys))
    return keys.size
}

function countFactoryCases(callee: TestCallee, table: unknown, cases: number): number {
  if (callee.type !== 'MemberExpression')
    return 0

  const modifier = readPropertyName(callee.property, callee.computed)
  if (modifier === 'each' || modifier === 'for')
    return countTestCases(callee.object, countTableRows(table) ?? 1)
  if (modifier === 'skipIf' || modifier === 'runIf' || modifier === 'extend')
    return countTestCases(callee.object, cases)
  return 0
}

function countTestCases(callee: TestCallee, cases = 1): number {
  switch (callee.type) {
    case 'Identifier': {
      const isTest = callee.name === 'it' || callee.name === 'test'
      return isTest ? cases : 0
    }
    case 'MemberExpression': {
      const modifier = readPropertyName(callee.property, callee.computed)
      if (modifier !== undefined && TEST_MODIFIERS.has(modifier))
        return countTestCases(callee.object, cases)
      return 0
    }
    case 'CallExpression':
      return countFactoryCases(callee.callee, callee.arguments[0], cases)
    case 'TaggedTemplateExpression':
      return countFactoryCases(callee.tag, undefined, cases)
    case 'ChainExpression':
      return countTestCases(callee.expression, cases)
    default:
      return 0
  }
}

export const ruleTestFileBudget: Rule.RuleModule = {
  create(context) {
    const {
      componentMaxCases = 18,
      componentMaxLines = 600,
      logicMaxCases = 40,
      logicMaxLines = 1000,
    }: TestFileBudgetOptions = context.options[0] ?? {}
    const isComponentTest = COMPONENT_TEST_FILE.test(context.filename)
    const maxLines = isComponentTest ? componentMaxLines : logicMaxLines
    const maxCases = isComponentTest ? componentMaxCases : logicMaxCases
    let caseCount = 0

    return {
      CallExpression(node) {
        caseCount += countTestCases(node.callee)
      },
      'Program:exit': function (node) {
        const lineCount = countEffectiveLines(context.sourceCode)
        if (lineCount > maxLines) {
          context.report({
            data: { actual: lineCount, limit: maxLines },
            loc: node.loc.start,
            messageId: 'tooManyLines',
          })
        }
        if (caseCount > maxCases) {
          context.report({
            data: { actual: caseCount, limit: maxCases },
            loc: node.loc.start,
            messageId: 'tooManyCases',
          })
        }
      },
    }
  },
  meta: {
    docs: {
      description: 'Enforce line and test case budgets for component and logic unit tests',
    },
    messages: {
      tooManyCases: `当前单测文件有 {{actual}} 条用例，上限为 {{limit}} 条。${SPLIT_GUIDANCE}`,
      tooManyLines: `当前单测文件有 {{actual}} 行有效代码，上限为 {{limit}} 行。${SPLIT_GUIDANCE}`,
    },
    schema: [
      {
        additionalProperties: false,
        properties: {
          componentMaxCases: { minimum: 0, type: 'integer' },
          componentMaxLines: { minimum: 0, type: 'integer' },
          logicMaxCases: { minimum: 0, type: 'integer' },
          logicMaxLines: { minimum: 0, type: 'integer' },
        },
        type: 'object',
      },
    ],
    type: 'problem',
  },
}
