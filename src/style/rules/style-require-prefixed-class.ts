import type { Rule } from 'eslint'
import { hasExternalAncestor, isExternal, selectorLoc, stringList, visitSelectors } from '../selectors'

export const ruleStyleRequirePrefixedClass: Rule.RuleModule = {
  meta: {
    type: 'problem',
    schema: [{ type: 'object', properties: { ignoreClasses: stringList, ignorePatterns: stringList }, additionalProperties: false }],
    messages: { prefix: '请将 .{{name}} 改为带组件或区域前缀的多词 kebab-case 类名，例如 .product-card-title。' },
  },
  create(context) {
    const { ignoreClasses = [], ignorePatterns = [] }: { ignoreClasses?: string[], ignorePatterns?: string[] } = context.options[0] ?? {}
    const patterns = ignorePatterns.map(pattern => new RegExp(pattern))
    return visitSelectors(context, (rule, block, ast) => {
      if (hasExternalAncestor(rule))
        return
      ast.walkClasses((node) => {
        const name = node.value
        if (isExternal(node) || /^(?:is|has)-.+/.test(name) || /^[a-z][a-z0-9]*(?:-[a-z0-9]+)+$/.test(name))
          return
        if (name.includes('#{') || name.includes('@{') || ignoreClasses.includes(name) || patterns.some(pattern => pattern.test(name)))
          return
        context.report({ loc: selectorLoc(context, block, rule, node), messageId: 'prefix', data: { name } })
      })
    })
  },
}
