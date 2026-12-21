import type { Rule } from 'eslint'
import { staticMemberName } from '../utils/ast-utils'

const defaults = ['map', 'filter', 'forEach', 'some', 'every', 'find', 'findIndex', 'flatMap', 'reduce', 'slice', 'includes', 'join']

export const ruleNoEmptyArrayFallbackChain: Rule.RuleModule = {
  meta: {
    type: 'problem',
    schema: [{ type: 'object', additionalProperties: false, properties: {
      methods: { type: 'array', items: { type: 'string' }, uniqueItems: true },
    } }],
    messages: { emptyArray: '不要在 {{method}} 前用 ?? [] 或 || [] 兜底。使用可选链，在消费结果时按需兜底，保留空数组时的返回语义。' },
  },
  create(context) {
    const methods = new Set<string>(context.options[0]?.methods ?? defaults)
    return {
      CallExpression({ callee }) {
        if (callee.type !== 'MemberExpression')
          return
        const { object } = callee
        const method = staticMemberName(callee)
        if (method && methods.has(method) && object.type === 'LogicalExpression'
          && object.operator !== '&&' && object.right.type === 'ArrayExpression' && !object.right.elements.length) {
          context.report({ node: object, messageId: 'emptyArray', data: { method } })
        }
      },
    }
  },
}
