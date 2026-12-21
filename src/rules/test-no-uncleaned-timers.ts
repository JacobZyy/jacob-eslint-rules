import type { Rule } from 'eslint'

type CallNode = Parameters<NonNullable<Rule.RuleListener['CallExpression']>>[0]
type AstNode = ReturnType<Rule.RuleContext['sourceCode']['getAncestors']>[number]

const CLEANUP_HOOKS = new Set(['afterEach', 'afterAll'])

function isFunction(node: AstNode): boolean {
  return node.type === 'ArrowFunctionExpression' || node.type === 'FunctionExpression' || node.type === 'FunctionDeclaration'
}

function isDescribeCallee(callee: CallNode['callee']): boolean {
  switch (callee.type) {
    case 'Identifier':
      return callee.name === 'describe' || callee.name === 'suite'
    case 'MemberExpression':
      return isDescribeCallee(callee.object)
    case 'CallExpression':
      return isDescribeCallee(callee.callee)
    case 'TaggedTemplateExpression':
      return isDescribeCallee(callee.tag)
    case 'ChainExpression':
      return isDescribeCallee(callee.expression)
    default:
      return false
  }
}

function getCleanupScope(ancestors: AstNode[]): AstNode | undefined {
  const callbackIndex = ancestors.findLastIndex(isFunction)
  const hook = ancestors[callbackIndex - 1]
  if (hook?.type !== 'CallExpression' || hook.arguments[0] !== ancestors[callbackIndex])
    return
  if (hook.callee.type !== 'Identifier' || !CLEANUP_HOOKS.has(hook.callee.name))
    return

  // 清理只属于注册钩子的套件。测试或普通函数内声明的钩子不能作为套件清理。
  const scopeIndex = ancestors.findLastIndex((node, index) => index < callbackIndex && (node.type === 'Program' || isFunction(node)))
  const scope = ancestors[scopeIndex]
  if (scope?.type === 'Program')
    return scope
  if (scope?.type !== 'ArrowFunctionExpression' && scope?.type !== 'FunctionExpression')
    return
  const parent = ancestors[scopeIndex - 1]
  if (parent?.type === 'CallExpression' && parent.arguments.includes(scope) && isDescribeCallee(parent.callee))
    return scope
}

function readViMethod(callee: CallNode['callee']): string | undefined {
  if (callee.type !== 'MemberExpression' || callee.object.type !== 'Identifier' || callee.object.name !== 'vi')
    return
  if (!callee.computed && callee.property.type === 'Identifier')
    return callee.property.name
  if (callee.computed && callee.property.type === 'Literal' && typeof callee.property.value === 'string')
    return callee.property.value
}

export const ruleTestNoUncleanedTimers: Rule.RuleModule = {
  create(context) {
    const { sourceCode } = context
    const timerCalls: CallNode[] = []
    const cleanupScopes = new Set<AstNode>()

    return {
      CallExpression(node) {
        const method = readViMethod(node.callee)
        if (method === 'useFakeTimers' || method === 'setSystemTime') {
          timerCalls.push(node)
          return
        }
        if (method === 'useRealTimers') {
          const scope = getCleanupScope(sourceCode.getAncestors(node))
          if (scope)
            cleanupScopes.add(scope)
        }
      },
      'Program:exit': function () {
        for (const node of timerCalls) {
          if (sourceCode.getAncestors(node).some(scope => cleanupScopes.has(scope)))
            continue
          context.report({ messageId: 'missingTimerCleanup', node })
        }
      },
    }
  },
  meta: {
    docs: {
      description: 'Require Vitest timer cleanup in the current or an enclosing suite',
    },
    messages: {
      missingTimerCleanup: '使用 vi.useFakeTimers() 或 vi.setSystemTime() 后，请在当前套件或外层补齐 afterEach(() => { vi.useRealTimers() })，避免定时器状态影响其他用例。',
    },
    schema: [],
    type: 'problem',
  },
}
