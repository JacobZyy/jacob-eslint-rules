import type { Rule } from 'eslint'
import { staticMemberName } from '../utils/ast-utils'

export const ruleNoRedundantFalsyFallback: Rule.RuleModule = {
  meta: {
    type: 'problem',
    hasSuggestions: true,
    schema: [{ type: 'object', additionalProperties: false, properties: {
      filterFunctions: { type: 'array', items: { type: 'string' }, uniqueItems: true },
    } }],
    messages: {
      redundant: '{{filter}} 已过滤假值。直接传入数组元素原值，删除 ?? 或 || 后的假值兜底，检查过滤后的元素类型。',
      remove: '移除假值兜底，保留左侧表达式。',
    },
  },
  create(context) {
    const functions = new Set<string>(context.options[0]?.filterFunctions ?? ['joinText'])
    const { sourceCode } = context
    function inspect(array: Extract<Rule.Node, { type: 'CallExpression' }>['arguments'][number], filter: string) {
      if (array.type !== 'ArrayExpression')
        return
      for (const node of array.elements) {
        if (node?.type !== 'LogicalExpression' || node.operator === '&&')
          continue
        const { left, right } = node
        const falsy = (right.type === 'Literal' && !right.value && !('regex' in right))
          || (right.type === 'Identifier' && ['undefined', 'NaN'].includes(right.name))
        if (!falsy)
          continue
        context.report({
          node,
          messageId: 'redundant',
          data: { filter },
          suggest: sourceCode.getCommentsInside(node).length
            ? []
            : [{
                messageId: 'remove',
                fix(fixer) {
                  const text = sourceCode.getText(left)
                  return fixer.replaceText(node, left.type === 'SequenceExpression' ? `(${text})` : text)
                },
              }],
        })
      }
    }
    return {
      CallExpression({ callee, arguments: args }) {
        const name = callee.type === 'Identifier' ? callee.name : staticMemberName(callee)
        if (name && functions.has(name)) {
          for (const arg of args)
            inspect(arg, name)
        }
        if (name === 'filter' && callee.type === 'MemberExpression' && callee.object.type !== 'Super'
          && args.length === 1 && args[0].type === 'Identifier' && args[0].name === 'Boolean') {
          inspect(callee.object, 'filter(Boolean)')
        }
      },
    }
  },
}
