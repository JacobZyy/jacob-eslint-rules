import type { Rule } from 'eslint'

export const ruleNoStringConstructor: Rule.RuleModule = {
  meta: {
    type: 'suggestion',
    hasSuggestions: true,
    schema: [],
    messages: {
      stringCall: '禁止 String(x)。使用 x?.toString()，先确认空值应返回 undefined 还是文本，并核对自定义转换逻辑。',
      optional: '改用可选链调用 toString()，空值将返回 undefined。',
    },
  },
  create(context) {
    const { sourceCode } = context
    return {
      CallExpression(node) {
        const { callee, arguments: args, parent } = node
        if (callee.type !== 'Identifier' || callee.name !== 'String' || !args.length)
          return
        const arg = args[0]
        const text = sourceCode.getText(arg)
        const simple = ['Identifier', 'ThisExpression', 'MemberExpression', 'CallExpression', 'ChainExpression'].includes(arg.type)
          && /^[a-z_$]/i.test(text) && !/^(?:function|class|async\s+function)\b/.test(text)
        const previous = sourceCode.getTokenBefore(node)
        // A leading parenthesis can turn a preceding statement into a call.
        const continuesLine = !simple && previous && node.loc && previous.loc.end.line < node.loc.start.line
          && ![';', '{', '=', ',', '('].includes(previous.value)
        const safe = args.length === 1 && arg.type !== 'SpreadElement' && !continuesLine
          && !sourceCode.getCommentsInside(node).length
          && !(parent.type === 'MemberExpression' && parent.object === node)
          && parent.type !== 'NewExpression' && parent.type !== 'TaggedTemplateExpression'
        context.report({
          node,
          messageId: 'stringCall',
          suggest: safe
            ? [{
                messageId: 'optional',
                fix(fixer) {
                  const receiver = simple ? text : `(${text})`
                  return fixer.replaceText(node, `${receiver}?.toString()`)
                },
              }]
            : [],
        })
      },
    }
  },
}
