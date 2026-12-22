import type { Rule } from 'eslint'
import { hasExternalAncestor, isExternal, selectorLoc, stringList, visitSelectors } from '../selectors'

export const ruleStyleNoBareTagSelector: Rule.RuleModule = {
  meta: {
    type: 'problem',
    schema: [{ type: 'object', properties: { ignoreTags: stringList }, additionalProperties: false }],
    messages: { bare: '请为 {{tag}} 添加组件类名并使用该类定位，避免裸标签选择器影响其他元素。' },
  },
  create(context) {
    const tags: string[] = context.options[0]?.ignoreTags ?? ['html', 'body']
    const ignored = new Set(tags.map(tag => tag.toLowerCase()))
    return visitSelectors(context, (rule, block, ast) => {
      if (hasExternalAncestor(rule))
        return
      ast.walkTags((node) => {
        if (isExternal(node) || !/^[a-z][\w-]*$/i.test(node.value) || ignored.has(node.value.toLowerCase()))
          return
        if (node.next()?.type === 'class' || node.next()?.type === 'id')
          return
        context.report({ loc: selectorLoc(context, block, rule, node), messageId: 'bare', data: { tag: node.value } })
      })
    })
  },
}
