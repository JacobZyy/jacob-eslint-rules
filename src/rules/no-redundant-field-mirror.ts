import type { Rule } from 'eslint'
import type { AstLikeNode, StatementList } from '../utils/ast-utils'
import { asAstLike, forEachStatementList, isIdentifierMemberChain, unwrapAst } from '../utils/ast-utils'

const NON_OBJECT_SOURCE_TYPES = new Set([
  'ArrayExpression',
  'ArrowFunctionExpression',
  'FunctionExpression',
  'Literal',
  'ObjectExpression',
  'TemplateLiteral',
])

function isCandidateSourceInit(rawNode: AstLikeNode): boolean {
  const node = unwrapAst(rawNode, { chain: true, ts: true })
  return !NON_OBJECT_SOURCE_TYPES.has(node.type)
}

function getSingleDeclarator(stmt: StatementList[number]) {
  if (stmt.type !== 'VariableDeclaration' || stmt.declarations.length !== 1)
    return null
  const declarator = stmt.declarations[0]
  if (declarator.id.type !== 'Identifier' || declarator.init === null || declarator.init === undefined)
    return null
  return declarator
}

function inspectStatements(statements: StatementList, context: Rule.RuleContext) {
  for (let i = 0; i < statements.length - 1; i++) {
    const sourceDeclarator = getSingleDeclarator(statements[i])
    if (sourceDeclarator === null)
      continue

    const sourceInit = asAstLike(sourceDeclarator.init)
    if (sourceInit === null || !isCandidateSourceInit(sourceInit) || sourceDeclarator.id.type !== 'Identifier')
      continue

    const sourceName = sourceDeclarator.id.name
    const mirrors: StatementList[number][] = []

    for (let j = i + 1; j < statements.length; j++) {
      const mirrorDeclarator = getSingleDeclarator(statements[j])
      if (mirrorDeclarator === null)
        break
      const mirrorInit = asAstLike(mirrorDeclarator.init)
      if (mirrorInit === null || !isIdentifierMemberChain(mirrorInit, sourceName, { chain: true, ts: true }))
        break
      mirrors.push(statements[j])
    }

    if (mirrors.length < 2)
      continue

    context.report({
      data: { source: sourceName },
      messageId: 'noRedundantFieldMirror',
      node: mirrors[0],
    })
    i += mirrors.length
  }
}

export const ruleNoRedundantFieldMirror: Rule.RuleModule = {
  create(context) {
    return forEachStatementList(statements => inspectStatements(statements, context))
  },
  meta: {
    docs: {
      description: 'Disallow declaring consecutive local variables that merely mirror fields of an immediately preceding local object',
    },
    messages: {
      noRedundantFieldMirror: '[AI-Hook] 禁止紧邻 "{{source}}" 声明多个无转换字段镜像变量；请直接访问源对象属性或一次性解构。',
    },
    schema: [],
    type: 'problem',
  },
}
