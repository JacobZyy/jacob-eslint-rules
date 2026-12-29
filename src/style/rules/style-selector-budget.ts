import type { Rule, SourceCode } from 'eslint'
import type { SelectorAnalysis, Specificity } from '../expand'
import { visitLocalSelectors } from '../expand'
import { stringList } from '../selectors'

interface Budget {
  maxSegments: number
  maxSpecificity: Specificity
}

const defaults: Budget = { maxSegments: 2, maxSpecificity: [0, 3, 0] }
const limit = { type: 'integer', minimum: 0 } as const

// ESLint creates all enabled rules before Program. Share the active limits
// with flat-selector even when users register the two rules individually.
const budgets = new WeakMap<SourceCode, Budget>()

export function budgetIssue(selector: SelectorAnalysis, sourceCode: SourceCode) {
  const { maxSegments, maxSpecificity } = budgets.get(sourceCode) ?? defaults
  const [ids, classes] = selector.specificity
  if (selector.hasNestedGlobal)
    return 'scopedGlobal'
  if (ids > maxSpecificity[0])
    return 'id'
  if (selector.segments > maxSegments)
    return 'segments'
  // The type/pseudo-element component never consumes the class budget.
  if (classes > maxSpecificity[1])
    return 'specificity'
}

export const ruleStyleSelectorBudget: Rule.RuleModule = {
  meta: {
    type: 'problem',
    schema: [{
      type: 'object',
      properties: {
        maxSegments: limit,
        maxSpecificity: { type: 'array', items: limit, minItems: 3, maxItems: 3 },
        ignorePatterns: stringList,
      },
      additionalProperties: false,
    }],
    messages: {
      scopedGlobal: '「{{selector}}」在本地容器内使用了 :global(...)。请移到顶层，或改用单层 :deep(...) 限定覆写范围。',
      id: '「{{selector}}」的 #id 权重为 {{ids}}，上限为 {{maxIds}}。请改用组件类名。',
      segments: '「{{selector}}」有 {{segments}} 个本地段，上限为 {{maxSegments}}。请为目标元素添加独立类名。',
      specificity: '「{{selector}}」的类权重为 {{classes}}，上限为 {{maxClasses}}。请减少叠加的类、属性或伪类。',
    },
  },
  create(context) {
    const { maxSegments = defaults.maxSegments, maxSpecificity = defaults.maxSpecificity }: Partial<Budget> = context.options[0] ?? {}
    budgets.set(context.sourceCode, { maxSegments, maxSpecificity })
    return visitLocalSelectors(context, (rule, block, selectors) => {
      for (const selector of selectors) {
        const messageId = budgetIssue(selector, context.sourceCode)
        if (!messageId)
          continue
        const [ids, classes] = selector.specificity
        context.report({
          loc: block.getLoc(rule),
          messageId,
          data: {
            selector: selector.selector,
            segments: selector.segments,
            ids,
            classes,
            maxSegments,
            maxIds: maxSpecificity[0],
            maxClasses: maxSpecificity[1],
          },
        })
      }
    })
  },
}
