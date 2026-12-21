import type { Rule } from 'eslint'

export const ruleNoDoubleTypeAssertion: Rule.RuleModule = {
  meta: {
    type: 'problem',
    schema: [],
    messages: { doubleAssertion: '禁止通过 as unknown as T 或 as any as T 绕过类型检查。修正源类型与目标契约，或校验字段后收窄类型。' },
  },
  create(context) {
    return {
      ':matches(TSAsExpression, TSTypeAssertion)[expression.type=/^(TSAsExpression|TSTypeAssertion)$/][expression.typeAnnotation.type=/^(TSUnknownKeyword|TSAnyKeyword)$/]': function (node: Rule.Node) {
        context.report({ node, messageId: 'doubleAssertion' })
      },
    }
  },
}
