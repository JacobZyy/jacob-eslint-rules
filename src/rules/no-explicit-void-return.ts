import type { Rule } from 'eslint'
import type { AstLikeNode } from '../utils/ast-utils'
import { asAstLike, collectExportedNames } from '../utils/ast-utils'

function hasExplicitVoidReturn(fnNode: AstLikeNode): boolean {
  const returnType = asAstLike(fnNode.returnType)
  const annotation = returnType === null
    ? null
    : asAstLike(returnType.typeAnnotation)
  return annotation !== null && annotation.type === 'TSVoidKeyword'
}

function isExportedDeclarator(declarator: AstLikeNode, exportedNames: Set<string>): boolean {
  const varDecl = asAstLike(declarator.parent)
  const container = varDecl === null
    ? null
    : asAstLike(varDecl.parent)
  if (container === null)
    return false

  if (container.type === 'ExportNamedDeclaration')
    return true

  if (container.type === 'Program') {
    const id = asAstLike(declarator.id)
    return id !== null && id.type === 'Identifier' && typeof id.name === 'string' && exportedNames.has(id.name)
  }

  return false
}

function isExportedClass(classNode: AstLikeNode, exportedNames: Set<string>): boolean {
  const parent = asAstLike(classNode.parent)
  if (parent === null)
    return false

  if (parent.type === 'ExportNamedDeclaration' || parent.type === 'ExportDefaultDeclaration')
    return true

  if (parent.type === 'Program') {
    const id = asAstLike(classNode.id)
    return id !== null && id.type === 'Identifier' && typeof id.name === 'string' && exportedNames.has(id.name)
  }

  if (parent.type === 'VariableDeclarator' && parent.init === classNode)
    return isExportedDeclarator(parent, exportedNames)

  return false
}

function isExportedObjectLiteral(objNode: AstLikeNode, exportedNames: Set<string>): boolean {
  const parent = asAstLike(objNode.parent)
  if (parent === null)
    return false

  if (parent.type === 'ExportDefaultDeclaration')
    return true

  if (parent.type === 'VariableDeclarator' && parent.init === objNode)
    return isExportedDeclarator(parent, exportedNames)

  return false
}

function isExportedFunctionLike(fnNode: AstLikeNode, exportedNames: Set<string>): boolean {
  const parent = asAstLike(fnNode.parent)
  if (parent === null)
    return false

  if (fnNode.type === 'FunctionDeclaration') {
    if (parent.type === 'ExportNamedDeclaration' || parent.type === 'ExportDefaultDeclaration')
      return true

    if (parent.type === 'Program') {
      const id = asAstLike(fnNode.id)
      return id !== null && id.type === 'Identifier' && typeof id.name === 'string' && exportedNames.has(id.name)
    }

    return false
  }

  if (parent.type === 'ExportDefaultDeclaration')
    return true

  if (parent.type === 'VariableDeclarator' && parent.init === fnNode)
    return isExportedDeclarator(parent, exportedNames)

  if (parent.type === 'MethodDefinition' && parent.value === fnNode) {
    if (parent.accessibility === 'private')
      return false
    const key = asAstLike(parent.key)
    if (key !== null && key.type === 'PrivateIdentifier')
      return false

    const classBody = asAstLike(parent.parent)
    const classNode = classBody === null
      ? null
      : asAstLike(classBody.parent)
    return classNode !== null && isExportedClass(classNode, exportedNames)
  }

  if (parent.type === 'Property' && parent.value === fnNode) {
    const objNode = asAstLike(parent.parent)
    return objNode !== null && isExportedObjectLiteral(objNode, exportedNames)
  }

  return false
}

export const ruleNoExplicitVoidReturn: Rule.RuleModule = {
  create(context) {
    let exportedNames = new Set<string>()

    function checkFunction(rawNode: Rule.Node) {
      const fnNode = asAstLike(rawNode)
      if (fnNode === null || !hasExplicitVoidReturn(fnNode))
        return
      if (isExportedFunctionLike(fnNode, exportedNames))
        return

      context.report({
        fix(fixer) {
          if (asAstLike(fnNode.body)?.type !== 'BlockStatement')
            return null

          // ESLint's ESTree types omit the parser's TypeScript annotation.
          const annotation = fnNode.returnType as Rule.Node
          const { sourceCode } = context
          const previous = sourceCode.getTokenBefore(annotation, { includeComments: true })
          if (previous?.value !== ')' || previous.type !== 'Punctuator' || sourceCode.getCommentsInside(annotation).length)
            return null

          return fixer.remove(annotation)
        },
        messageId: 'noExplicitVoidReturn',
        node: rawNode,
      })
    }

    return {
      ArrowFunctionExpression: checkFunction,
      FunctionDeclaration: checkFunction,
      FunctionExpression: checkFunction,
      Program(program) {
        exportedNames = collectExportedNames(program)
      },
    }
  },
  meta: {
    docs: {
      description: 'Disallow inferable explicit : void return types on non-exported functions',
    },
    fixable: 'code',
    messages: {
      noExplicitVoidReturn: '[AI-Hook] 普通函数省略可推断的 : void 返回类型；需要声明返回契约时使用类型签名或导出函数。',
    },
    schema: [],
    type: 'problem',
  },
}
