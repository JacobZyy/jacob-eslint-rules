import type { Rule } from 'eslint'
import type { AstLikeNode, StatementList } from '../utils/ast-utils'
import { asAstLike, forEachStatementList, unwrapAst } from '../utils/ast-utils'

const SKIPPED_CHILD_KEYS = new Set(['loc', 'parent', 'range'])

function isPureDefaultInit(rawNode: AstLikeNode): boolean {
  const node = unwrapAst(rawNode, { chain: true, ts: true })
  switch (node.type) {
    case 'Identifier':
    case 'Literal':
    case 'ThisExpression':
      return true
    case 'ArrayExpression':
      return Array.isArray(node.elements) && node.elements.length === 0
    case 'ObjectExpression':
      return Array.isArray(node.properties) && node.properties.length === 0
    case 'TemplateLiteral':
      return Array.isArray(node.expressions) && node.expressions.length === 0
    case 'UnaryExpression': {
      const arg = asAstLike(node.argument)
      return arg !== null && isPureDefaultInit(arg)
    }
    case 'MemberExpression': {
      if (node.computed)
        return false
      const base = asAstLike(node.object)
      return base !== null && isPureDefaultInit(base)
    }
    default:
      return false
  }
}

function referencesIdentifier(node: unknown, targetName: string): boolean {
  if (Array.isArray(node))
    return node.some(item => referencesIdentifier(item, targetName))

  const ast = asAstLike(node)
  if (ast === null)
    return false

  if (ast.type === 'Identifier')
    return ast.name === targetName

  for (const [key, value] of Object.entries(ast)) {
    if (SKIPPED_CHILD_KEYS.has(key))
      continue
    // 跳过非计算属性名与未简写对象键，避免把 error.message 误判为引用局部变量 message
    if (ast.type === 'MemberExpression' && key === 'property' && !ast.computed)
      continue
    if (ast.type === 'Property' && key === 'key' && !ast.computed && !ast.shorthand)
      continue
    if (referencesIdentifier(value, targetName))
      return true
  }

  return false
}

function extractSingleStatement(node: AstLikeNode): AstLikeNode | null {
  if (node.type !== 'BlockStatement')
    return node
  if (!Array.isArray(node.body) || node.body.length !== 1)
    return null
  return asAstLike(node.body[0])
}

function isDirectOverwrite(ifNode: AstLikeNode, varName: string): boolean {
  if (ifNode.type !== 'IfStatement' || ifNode.alternate !== null)
    return false

  const consequent = asAstLike(ifNode.consequent)
  if (consequent === null)
    return false

  const stmt = extractSingleStatement(consequent)
  if (stmt === null || stmt.type !== 'ExpressionStatement')
    return false

  const expr = asAstLike(stmt.expression)
  if (expr === null || expr.type !== 'AssignmentExpression' || expr.operator !== '=')
    return false

  const left = asAstLike(expr.left)
  if (left === null || left.type !== 'Identifier' || left.name !== varName)
    return false

  return !referencesIdentifier(expr.right, varName)
}

function inspectStatements(statements: StatementList, context: Rule.RuleContext) {
  for (let i = 0; i < statements.length - 1; i++) {
    const current = statements[i]
    if (current.type !== 'VariableDeclaration' || current.kind !== 'let' || current.declarations.length !== 1)
      continue

    const declarator = current.declarations[0]
    if (declarator.id.type !== 'Identifier' || declarator.init === null || declarator.init === undefined)
      continue

    const init = asAstLike(declarator.init)
    const next = asAstLike(statements[i + 1])
    if (init === null || next === null)
      continue

    if (!isPureDefaultInit(init) || !isDirectOverwrite(next, declarator.id.name))
      continue

    context.report({
      messageId: 'noLetDefaultOverwrite',
      node: current,
    })
  }
}

export const ruleNoLetDefaultOverwrite: Rule.RuleModule = {
  create(context) {
    return forEachStatementList(statements => inspectStatements(statements, context))
  },
  meta: {
    docs: {
      description: 'Disallow initializing a let default value and overwriting it in an immediately following single-branch if statement',
    },
    messages: {
      noLetDefaultOverwrite: '[AI-Hook] 禁止先用 let 赋默认值再紧跟单分支 if 覆盖；请改用早返回、三元/逻辑表达或直接赋值。',
    },
    schema: [],
    type: 'problem',
  },
}
