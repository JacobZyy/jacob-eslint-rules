import type { Rule } from 'eslint'

export const ruleNoMultilineTernaryBranch: Rule.RuleModule = {
  create(context) {
    return {
      ConditionalExpression({ alternate, consequent }) {
        const branch = [consequent, alternate].find(({ loc }) =>
          loc != null && loc.start.line !== loc.end.line,
        )
        if (branch)
          context.report({ messageId: 'preferIfElse', node: branch })
      },
    }
  },
  meta: {
    docs: {
      description: 'Prefer if/else when a ternary branch spans multiple lines',
    },
    messages: {
      preferIfElse: '三目表达式的分支跨行，请优先改用 if/else 或提前返回。',
    },
    schema: [],
    type: 'suggestion',
  },
}
