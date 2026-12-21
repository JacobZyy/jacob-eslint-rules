import type { Rule } from 'eslint'

export const ruleIfNewlineCurly: Rule.RuleModule = {
  create(context) {
    return {
      IfStatement(node) {
        const { consequent, test } = node
        if (
          consequent.type === 'BlockStatement'
          || test.loc === undefined
          || consequent.loc === undefined
          || test.loc === null
          || consequent.loc === null
          || test.loc.end.line !== consequent.loc.start.line
          || consequent.range === undefined
        ) {
          return
        }

        const [start, consequentEnd] = consequent.range
        const nextToken = context.sourceCode.getTokenAfter(consequent, {
          includeComments: true,
        })
        const trailingComment = (nextToken?.type === 'Line' || nextToken?.type === 'Block')
          && nextToken.loc?.start.line === consequent.loc?.end.line
          ? nextToken
          : undefined
        const end = trailingComment?.range?.[1] ?? consequentEnd
        const body = context.sourceCode.text.slice(start, end)

        context.report({
          fix: fixer => fixer.replaceTextRange(
            [start, end],
            `{\n${body}\n}`,
          ),
          messageId: 'expectedMultilineBlock',
          node,
        })
      },
    }
  },
  meta: {
    docs: {
      description: 'Require same-line if bodies to use multiline curly brackets',
    },
    fixable: 'code',
    messages: {
      expectedMultilineBlock: 'Expected a multiline braced body after this if condition.',
    },
    schema: [],
    type: 'layout',
  },
}
