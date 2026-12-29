import type { Rule } from 'eslint'
import type { Rule as StyleRule } from 'postcss'
import { hasLocalDeclarationTarget } from '../expand'
import { getParsedStyleBlocks } from '../parser'
import { keyframes, stringList } from '../selectors'

export const ruleStyleNoImportant: Rule.RuleModule = {
  meta: {
    type: 'problem',
    schema: [{ type: 'object', properties: { ignorePatterns: stringList }, additionalProperties: false }],
    messages: {
      important: '本地样式请勿使用 !important。覆写子组件根节点请用同元素复合类（如 .submit-btn.zz-button）或单层 :deep(...)。',
    },
  },
  create(context) {
    const ignorePatterns: string[] = context.options[0]?.ignorePatterns ?? []
    const patterns = ignorePatterns.map(pattern => new RegExp(pattern))
    const local = new WeakMap<StyleRule, boolean>()
    return {
      Program() {
        for (const block of getParsedStyleBlocks(context)) {
          block.root.walkDecls((decl) => {
            if (!decl.important)
              return
            // A conditional at-rule can wrap declarations without changing their selector.
            let parent = decl.parent
            while (parent?.type === 'atrule') {
              if (keyframes.test(parent.name))
                return
              parent = parent.parent
            }
            if (parent?.type === 'rule') {
              if (!local.has(parent))
                local.set(parent, hasLocalDeclarationTarget(parent, patterns))
              if (!local.get(parent))
                return
            }
            context.report({ loc: block.getLoc(decl), messageId: 'important' })
          })
        }
      },
    }
  },
}
