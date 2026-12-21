import type { Rule } from 'eslint'

type Expression = Extract<Rule.Node, { type: 'ConditionalExpression' }>['test']

function isUndefined(node: Expression) {
  return node.type === 'Identifier' && node.name === 'undefined'
}

function isNullish(node: Expression | { type: 'PrivateIdentifier' }) {
  return (node.type === 'Literal' && node.value === null)
    || (node.type !== 'PrivateIdentifier' && isUndefined(node))
}

function narrows(node: Expression | { type: 'PrivateIdentifier' }): boolean {
  if (node.type === 'UnaryExpression')
    return node.operator === 'typeof' || (node.operator === '!' && narrows(node.argument))
  if (node.type === 'LogicalExpression')
    return narrows(node.left) || narrows(node.right)
  return node.type === 'BinaryExpression' && (node.operator === 'in' || node.operator === 'instanceof'
    || narrows(node.left) || narrows(node.right))
}

export const ruleNoTernaryUndefinedBranch: Rule.RuleModule = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      nullish: '不要用判空三元返回 undefined。使用可选链、提前返回或直接透传，保留 null 与 undefined 的区别。',
      conditional: '不要用普通条件三元返回 undefined。使用卫语句或可选链，避免用 && 意外返回 false、0 或空字符串。',
    },
  },
  create(context) {
    return {
      ConditionalExpression(node) {
        const { test, parent } = node
        if (!isUndefined(node.consequent) && !isUndefined(node.alternate))
          return
        if (test.type === 'BinaryExpression' && ['==', '!=', '===', '!=='].includes(test.operator)
          && (isNullish(test.left) || isNullish(test.right))) {
          context.report({ node, messageId: 'nullish' })
        }
        else if (parent.type !== 'Property' && parent.type !== 'ArrayExpression' && !narrows(test)) {
          context.report({ node, messageId: 'conditional' })
        }
      },
    }
  },
}
