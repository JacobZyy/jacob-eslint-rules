import type { Rule } from 'eslint'
import { visitLocalSelectors } from '../expand'
import { stringList } from '../selectors'
import { budgetIssue } from './style-selector-budget'

export const ruleStyleFlatSelector: Rule.RuleModule = {
  meta: {
    type: 'problem',
    schema: [{
      type: 'object',
      properties: {
        ignorePatterns: stringList,
        maxDepth: { type: 'integer', minimum: 0, description: 'Deprecated. Retained for compatibility with 0.2.2.' },
      },
      additionalProperties: false,
    }],
    messages: {
      chain: '普通子元素请直接平铺为独立类名。父状态控制子元素时，推荐使用 SCSS 状态嵌套，如 .card { &.is-disabled { .card-title {} } }。覆写子组件根节点请用同元素复合类（如 .submit-btn.zz-button）或单层 :deep(...)，勿用 !important。',
    },
  },
  create(context) {
    return visitLocalSelectors(context, (rule, block, selectors) => {
      const hasChain = selectors.some(selector => selector.isStaticParentChild
        && selector.specificity[0] === 0 && !budgetIssue(selector, context.sourceCode))
      if (hasChain)
        context.report({ loc: block.getLoc(rule), messageId: 'chain' })
    })
  },
}
