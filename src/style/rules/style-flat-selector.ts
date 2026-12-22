import type { Rule } from 'eslint'
import { hasExternalAncestor, isExternal, visitSelectors } from '../selectors'

export const ruleStyleFlatSelector: Rule.RuleModule = {
  meta: {
    type: 'problem',
    schema: [{ type: 'object', properties: { maxDepth: { type: 'integer', minimum: 0 } }, additionalProperties: false }],
    messages: {
      depth: '嵌套超过 {{maxDepth}} 层，请提取为独立的组件类选择器。',
      chain: '请为目标元素添加独立类名，移除后代、子元素或兄弟选择器链，嵌套仅保留同元素状态。',
    },
  },
  create(context) {
    const maxDepth = context.options[0]?.maxDepth ?? 1
    return visitSelectors(context, (rule, block, ast, depth) => {
      if (hasExternalAncestor(rule, true))
        return
      if (depth > maxDepth) {
        context.report({ loc: block.getLoc(rule), messageId: 'depth', data: { maxDepth } })
        return
      }
      const implicit = depth > 0 && ast.nodes.some(selector => !selector.nodes.some(node => node.type === 'nesting'))
      let chain = implicit
      ast.walkCombinators((node) => {
        if (!isExternal(node, true))
          chain = true
      })
      if (chain)
        context.report({ loc: block.getLoc(rule), messageId: 'chain' })
    })
  },
}
