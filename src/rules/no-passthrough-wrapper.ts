import type { Rule } from 'eslint'
import type { AstLikeNode, ProgramNode } from '../utils/ast-utils'
import { asAstLike, collectExportedNames, isIdentifierMemberChain, unwrapAst } from '../utils/ast-utils'

interface SimpleParam {
  isRest: boolean
  name: string
}

type DeclIdentifier = NonNullable<Extract<Rule.Node, { type: 'FunctionDeclaration' }>['id']>

function isTopLevelBinding(declNode: Rule.Node): boolean {
  if (declNode.type === 'FunctionDeclaration')
    return declNode.parent.type === 'Program'
  if (declNode.type === 'VariableDeclarator')
    return declNode.parent.type === 'VariableDeclaration' && declNode.parent.parent?.type === 'Program'
  return false
}

function collectVueTemplateCallbackNames(program: ProgramNode): Set<string> {
  const result = new Set<string>()
  const programLike = asAstLike(program)
  const templateBody = programLike === null
    ? null
    : asAstLike(programLike.templateBody)
  if (templateBody === null)
    return result

  function visit(rawNode: unknown) {
    const node = asAstLike(rawNode)
    if (node === null)
      return

    if (node.type === 'VExpressionContainer' && Array.isArray(node.references)) {
      for (const rawRef of node.references) {
        if (typeof rawRef !== 'object' || rawRef === null || !('id' in rawRef))
          continue
        const id = asAstLike(rawRef.id)
        if (id === null || id.type !== 'Identifier' || typeof id.name !== 'string')
          continue
        const parent = asAstLike(id.parent)
        const isDirectCall = parent?.type === 'CallExpression' && parent.callee === id
        if (!isDirectCall)
          result.add(id.name)
      }
      return
    }

    if (node.type === 'VAttribute') {
      visit(node.value)
      return
    }

    if (node.type === 'VElement') {
      const startTag = asAstLike(node.startTag)
      if (startTag !== null && Array.isArray(startTag.attributes)) {
        for (const attr of startTag.attributes)
          visit(attr)
      }
      if (Array.isArray(node.children)) {
        for (const child of node.children)
          visit(child)
      }
    }
  }

  visit(templateBody)
  return result
}

function hasCallbackValueReference(
  declNode: Rule.Node,
  declId: DeclIdentifier,
  context: Rule.RuleContext,
  vueTemplateCallbackNames: Set<string>,
): boolean {
  if (isTopLevelBinding(declNode) && vueTemplateCallbackNames.has(declId.name))
    return true

  const variables = context.sourceCode.getDeclaredVariables(declNode)
  for (const variable of variables) {
    // FunctionDeclaration 的 getDeclaredVariables 会同时包含参数绑定，只核对声明标识符自身。
    if (!variable.identifiers.includes(declId))
      continue

    for (const ref of variable.references) {
      // eslint-plugin-vue 会为 <script setup> 模板使用注入指向声明节点的自引用，模板回调用途由 templateBody 单独识别。
      if (ref.init || !ref.isRead() || ref.identifier === declId)
        continue
      if ('isValueReference' in ref && ref.isValueReference === false)
        continue

      const identifier = ref.identifier as { parent?: { callee?: unknown, type?: string } }
      const parent = identifier.parent
      const isDirectCall = parent?.type === 'CallExpression' && parent.callee === identifier
      if (!isDirectCall)
        return true
    }
  }
  return false
}

function hasTypePredicateReturn(fnNode: AstLikeNode): boolean {
  const returnType = asAstLike(fnNode.returnType)
  const annotation = returnType === null
    ? null
    : asAstLike(returnType.typeAnnotation)
  return annotation !== null && annotation.type === 'TSTypePredicate'
}

function parseSimpleParams(params: unknown): SimpleParam[] | null {
  if (!Array.isArray(params))
    return null

  const result: SimpleParam[] = []
  for (const rawParam of params) {
    const param = asAstLike(rawParam)
    if (param === null)
      return null

    if (param.type === 'Identifier' && typeof param.name === 'string') {
      result.push({ isRest: false, name: param.name })
      continue
    }

    if (param.type === 'RestElement') {
      const arg = asAstLike(param.argument)
      if (arg !== null && arg.type === 'Identifier' && typeof arg.name === 'string') {
        result.push({ isRest: true, name: arg.name })
        continue
      }
    }

    return null
  }
  return result
}

function extractSingleBody(rawBody: unknown): { expr: AstLikeNode, isReturn: boolean } | null {
  const body = asAstLike(rawBody)
  if (body === null)
    return null

  if (body.type !== 'BlockStatement')
    return { expr: body, isReturn: true }

  if (!Array.isArray(body.body) || body.body.length !== 1)
    return null

  const stmt = asAstLike(body.body[0])
  if (stmt === null)
    return null

  if (stmt.type === 'ReturnStatement') {
    const arg = asAstLike(stmt.argument)
    return arg === null
      ? null
      : { expr: arg, isReturn: true }
  }

  if (stmt.type === 'ExpressionStatement') {
    const expr = asAstLike(stmt.expression)
    return expr === null
      ? null
      : { expr, isReturn: false }
  }

  return null
}

function isSimpleCallee(rawCallee: unknown): boolean {
  const raw = asAstLike(rawCallee)
  if (raw === null)
    return false

  const callee = unwrapAst(raw, { chain: true })
  if (callee.type === 'Identifier')
    return true

  if (callee.type !== 'MemberExpression' || callee.computed)
    return false

  const prop = asAstLike(callee.property)
  if (prop === null || prop.type !== 'Identifier')
    return false

  return isSimpleCallee(callee.object)
}

function matchesForwardedArgs(params: SimpleParam[], rawArgs: unknown): boolean {
  if (!Array.isArray(rawArgs) || rawArgs.length !== params.length)
    return false

  for (let i = 0; i < params.length; i++) {
    const arg = asAstLike(rawArgs[i])
    if (arg === null)
      return false

    const param = params[i]
    if (param.isRest) {
      const spreadArg = arg.type === 'SpreadElement'
        ? asAstLike(arg.argument)
        : null
      if (spreadArg === null || spreadArg.type !== 'Identifier' || spreadArg.name !== param.name)
        return false
      continue
    }

    if (arg.type !== 'Identifier' || arg.name !== param.name)
      return false
  }

  return true
}

function checkFunctionNode(
  fnNode: AstLikeNode,
  reportNode: Rule.Node,
  declId: DeclIdentifier,
  context: Rule.RuleContext,
  vueTemplateCallbackNames: Set<string>,
) {
  if (fnNode.async || fnNode.generator || hasTypePredicateReturn(fnNode))
    return

  const params = parseSimpleParams(fnNode.params)
  if (params === null)
    return

  const singleBody = extractSingleBody(fnNode.body)
  if (singleBody === null || !singleBody.isReturn)
    return

  const inner = unwrapAst(singleBody.expr, { chain: true })

  if (inner.type === 'CallExpression') {
    const hasGenericArgs = Boolean(inner.typeArguments || inner.typeParameters)
    if (hasGenericArgs || !isSimpleCallee(inner.callee) || !matchesForwardedArgs(params, inner.arguments))
      return

    const rawCallee = asAstLike(inner.callee)
    const calleeNode = rawCallee === null
      ? null
      : unwrapAst(rawCallee, { chain: true })
    const isMemberCallee = calleeNode?.type === 'MemberExpression'
    const hasRestParam = params.some(param => param.isRest)
    if ((isMemberCallee || !hasRestParam) && hasCallbackValueReference(reportNode, declId, context, vueTemplateCallbackNames))
      return

    context.report({
      messageId: 'noPassthroughWrapper',
      node: reportNode,
    })
    return
  }

  if (params.length === 1 && !params[0].isRest && isIdentifierMemberChain(inner, params[0].name, { chain: true })) {
    context.report({
      messageId: 'noPassthroughWrapper',
      node: reportNode,
    })
  }
}

export const ruleNoPassthroughWrapper: Rule.RuleModule = {
  create(context) {
    let exportedNames = new Set<string>()
    let vueTemplateCallbackNames = new Set<string>()

    return {
      FunctionDeclaration(node) {
        if (node.id === null)
          return
        if (node.parent.type === 'ExportNamedDeclaration' || node.parent.type === 'ExportDefaultDeclaration')
          return
        if (exportedNames.has(node.id.name))
          return

        const astFn = asAstLike(node)
        if (astFn !== null)
          checkFunctionNode(astFn, node, node.id, context, vueTemplateCallbackNames)
      },
      Program(program) {
        exportedNames = collectExportedNames(program)
        vueTemplateCallbackNames = collectVueTemplateCallbackNames(program)
      },
      VariableDeclarator(node) {
        if (node.id.type !== 'Identifier' || node.init === null || node.init === undefined)
          return
        if (node.init.type !== 'ArrowFunctionExpression' && node.init.type !== 'FunctionExpression')
          return
        if (node.parent.type === 'VariableDeclaration' && node.parent.parent?.type === 'ExportNamedDeclaration')
          return
        if (exportedNames.has(node.id.name))
          return
        if ('typeAnnotation' in node.id && Boolean(node.id.typeAnnotation))
          return

        const astFn = asAstLike(node.init)
        if (astFn !== null)
          checkFunctionNode(astFn, node, node.id, context, vueTemplateCallbackNames)
      },
    }
  },
  meta: {
    docs: {
      description: 'Disallow trivial non-exported wrapper functions that only forward parameters or read a single property',
    },
    messages: {
      noPassthroughWrapper: '[AI-Hook] 禁止定义仅透传转发或单字段读取的无价值局部包装函数；请直接调用目标函数或访问属性。',
    },
    schema: [],
    type: 'problem',
  },
}
