import type { Rule } from 'eslint'
import type { AstLikeNode } from '../utils/ast-utils'
import { asAstLike, unwrapAst } from '../utils/ast-utils'

const BOOLEAN_BINARY_OPERATORS = new Set([
  '!=',
  '!==',
  '<',
  '<=',
  '==',
  '===',
  '>',
  '>=',
  'in',
  'instanceof',
])

function readBooleanLiteral(rawNode: AstLikeNode): boolean | null {
  const node = unwrapAst(rawNode, { chain: true, ts: true })
  if (node.type === 'Literal' && typeof node.value === 'boolean')
    return node.value

  if (node.type === 'UnaryExpression' && node.operator === '!') {
    const arg = asAstLike(node.argument)
    const inner = arg === null
      ? null
      : unwrapAst(arg, { chain: true, ts: true })
    if (inner !== null && inner.type === 'Literal')
      return !inner.value
  }

  return null
}

function isBooleanCheckExpression(rawNode: AstLikeNode): boolean {
  const node = unwrapAst(rawNode, { chain: true, ts: true })
  if (readBooleanLiteral(node) !== null)
    return true

  if (node.type === 'UnaryExpression' && node.operator === '!')
    return true

  if (node.type === 'BinaryExpression' && typeof node.operator === 'string' && BOOLEAN_BINARY_OPERATORS.has(node.operator))
    return true

  if (node.type === 'CallExpression') {
    const callee = asAstLike(node.callee)
    return callee !== null && callee.type === 'Identifier' && callee.name === 'Boolean'
  }

  return false
}

function collectReturnExpressions(rawNode: AstLikeNode, result: AstLikeNode[]) {
  switch (rawNode.type) {
    case 'ArrowFunctionExpression':
    case 'ClassDeclaration':
    case 'ClassExpression':
    case 'FunctionDeclaration':
    case 'FunctionExpression':
    case 'TryStatement':
      return
    case 'ReturnStatement': {
      const arg = asAstLike(rawNode.argument)
      if (arg !== null)
        result.push(arg)
      return
    }
    case 'BlockStatement': {
      if (Array.isArray(rawNode.body)) {
        for (const item of rawNode.body) {
          const stmt = asAstLike(item)
          if (stmt !== null)
            collectReturnExpressions(stmt, result)
        }
      }
      return
    }
    case 'IfStatement': {
      const consequent = asAstLike(rawNode.consequent)
      if (consequent !== null)
        collectReturnExpressions(consequent, result)
      const alternate = asAstLike(rawNode.alternate)
      if (alternate !== null)
        collectReturnExpressions(alternate, result)
      return
    }
    case 'SwitchStatement': {
      if (Array.isArray(rawNode.cases)) {
        for (const rawCase of rawNode.cases) {
          const switchCase = asAstLike(rawCase)
          if (switchCase !== null && Array.isArray(switchCase.consequent)) {
            for (const item of switchCase.consequent) {
              const stmt = asAstLike(item)
              if (stmt !== null)
                collectReturnExpressions(stmt, result)
            }
          }
        }
      }
      return
    }
    case 'DoWhileStatement':
    case 'ForInStatement':
    case 'ForOfStatement':
    case 'ForStatement':
    case 'LabeledStatement':
    case 'WhileStatement':
    case 'WithStatement': {
      const body = asAstLike(rawNode.body)
      if (body !== null)
        collectReturnExpressions(body, result)
    }
  }
}

function isOppositeBooleanProbeExpr(expr: AstLikeNode, catchBool: boolean): boolean {
  const literalBool = readBooleanLiteral(expr)
  if (literalBool !== null)
    return literalBool === !catchBool
  return catchBool === false && isBooleanCheckExpression(expr)
}

function hasBooleanProbeReturn(tryBlock: unknown, catchBool: boolean): boolean {
  const blockNode = asAstLike(tryBlock)
  if (blockNode === null)
    return false

  const returnExprs: AstLikeNode[] = []
  collectReturnExpressions(blockNode, returnExprs)
  return returnExprs.some(expr => isOppositeBooleanProbeExpr(expr, catchBool))
}

function hasTrailingBooleanProbeReturn(tryStmt: AstLikeNode, catchBool: boolean): boolean {
  const parent = asAstLike(tryStmt.parent)
  if (parent === null)
    return false

  const rawList = parent.type === 'SwitchCase'
    ? parent.consequent
    : parent.body
  if (!Array.isArray(rawList))
    return false

  const index = rawList.indexOf(tryStmt)
  if (index === -1 || index + 1 >= rawList.length)
    return false

  const nextStmt = asAstLike(rawList[index + 1])
  if (nextStmt === null || nextStmt.type !== 'ReturnStatement')
    return false

  const arg = asAstLike(nextStmt.argument)
  return arg !== null && isOppositeBooleanProbeExpr(arg, catchBool)
}

function isEmptyTemplateLiteral(node: AstLikeNode): boolean {
  if (!Array.isArray(node.expressions) || node.expressions.length > 0 || !Array.isArray(node.quasis))
    return false

  return node.quasis.every((rawQuasi) => {
    if (typeof rawQuasi !== 'object' || rawQuasi === null || !('value' in rawQuasi))
      return false
    const quasiValue = rawQuasi.value
    return typeof quasiValue === 'object' && quasiValue !== null && 'raw' in quasiValue && quasiValue.raw === ''
  })
}

function isZeroOrFalseLiteral(value: unknown): boolean {
  return value === null || value === '' || value === 0 || value === 0n || value === false
}

function isSilentFallbackValue(rawNode: AstLikeNode): boolean {
  const node = unwrapAst(rawNode, { chain: true, ts: true })
  switch (node.type) {
    case 'Identifier':
      return node.name === 'undefined' || node.name === 'NaN'
    case 'Literal':
      return isZeroOrFalseLiteral(node.value)
    case 'ArrayExpression':
      return Array.isArray(node.elements) && node.elements.length === 0
    case 'ObjectExpression':
      return Array.isArray(node.properties) && node.properties.length === 0
    case 'TemplateLiteral':
      return isEmptyTemplateLiteral(node)
    case 'UnaryExpression': {
      if (node.operator === 'void')
        return true
      const arg = asAstLike(node.argument)
      const inner = arg === null
        ? null
        : unwrapAst(arg, { chain: true, ts: true })
      if (inner === null || inner.type !== 'Literal')
        return false
      if (node.operator === '+' || node.operator === '-')
        return inner.value === 0 || inner.value === 0n
      if (node.operator === '!')
        return Boolean(inner.value)
      return false
    }
    default:
      return false
  }
}

export const ruleNoCatchSilentFallback: Rule.RuleModule = {
  create(context) {
    return {
      CatchClause(node) {
        if (node.body.body.length !== 1)
          return

        const soleStmt = node.body.body[0]
        if (soleStmt.type !== 'ReturnStatement')
          return

        if (soleStmt.argument === null || soleStmt.argument === undefined) {
          context.report({
            messageId: 'noCatchSilentFallback',
            node: soleStmt,
          })
          return
        }

        const arg = asAstLike(soleStmt.argument)
        if (arg === null || !isSilentFallbackValue(arg))
          return

        const catchBool = readBooleanLiteral(arg)
        const tryStmt = asAstLike(node.parent)
        if (
          catchBool !== null
          && tryStmt !== null
          && tryStmt.type === 'TryStatement'
          && (hasBooleanProbeReturn(tryStmt.block, catchBool) || hasTrailingBooleanProbeReturn(tryStmt, catchBool))
        ) {
          return
        }

        context.report({
          messageId: 'noCatchSilentFallback',
          node: soleStmt,
        })
      },
    }
  },
  meta: {
    docs: {
      description: 'Disallow catch blocks that silently return a dummy or empty fallback without handling, logging, or rethrowing',
    },
    messages: {
      noCatchSilentFallback: '[AI-Hook] 禁止在 catch 中无任何恢复、上报或提示逻辑却静默返回空值/假默认值；请向上传播错误或显式处理异常。',
    },
    schema: [],
    type: 'problem',
  },
}
