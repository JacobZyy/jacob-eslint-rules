import type { Rule } from 'eslint'
import type { Rule as StyleRule } from 'postcss'
import type { ParsedStyleBlock } from './parser'
import selectorParser from 'postcss-selector-parser'
import { getParsedStyleBlocks } from './parser'

export const stringList = { type: 'array', items: { type: 'string' } } as const

const cache = new WeakMap<StyleRule, selectorParser.Root>()

function parseSelector(rule: StyleRule) {
  const cached = cache.get(rule)
  if (cached)
    return cached
  try {
    const ast = selectorParser().astSync(rule.raws.selector?.raw ?? rule.selector)
    cache.set(rule, ast)
    return ast
  }
  catch {
    // Preprocessor syntax may not be a CSS selector.
  }
}

export function visitSelectors(context: Rule.RuleContext, visit: (rule: StyleRule, block: ParsedStyleBlock, ast: selectorParser.Root, depth: number) => void): Rule.RuleListener {
  return {
    Program() {
      for (const block of getParsedStyleBlocks(context)) {
        block.root.walkRules((rule) => {
          let depth = 0
          for (let parent = rule.parent; parent && parent.type !== 'root'; parent = parent.parent) {
            if (parent.type === 'atrule' && /(?:^|-)keyframes$/i.test(parent.name))
              return
            if (parent.type === 'rule')
              depth++
          }
          const ast = parseSelector(rule)
          if (ast)
            visit(rule, block, ast, depth)
        })
      }
    },
  }
}

function isExternalPseudo(value: string, slotted: boolean) {
  return [':deep', '::v-deep', ':global'].includes(value) || (slotted && value === ':slotted')
}

function isDeepBoundary(node: selectorParser.Node) {
  return (node.type === 'combinator' && ['>>>', '/deep/'].includes(node.value))
    || (node.type === 'pseudo' && ['::v-deep', ':deep'].includes(node.value) && !node.nodes?.length)
}

export function hasExternalAncestor(rule: StyleRule, slotted = false) {
  for (let parent = rule.parent; parent && parent.type !== 'root'; parent = parent.parent) {
    if (parent.type !== 'rule')
      continue
    let external = false
    parseSelector(parent)?.walk((node) => {
      if (isDeepBoundary(node) || (node.type === 'pseudo' && isExternalPseudo(node.value, slotted))) {
        external = true
        return false
      }
    })
    if (external)
      return true
  }
  return false
}

export function isExternal(node: selectorParser.Node, slotted = false) {
  for (let sibling: selectorParser.Node | undefined = node; sibling; sibling = sibling.prev()) {
    if (isDeepBoundary(sibling))
      return true
  }
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (parent.type === 'pseudo' && (isExternalPseudo(parent.value, slotted) || [':lang', ':dir', ':nth-child', ':nth-last-child', ':nth-of-type', ':nth-last-of-type'].includes(parent.value)))
      return true
  }
  return false
}

export function selectorLoc(context: Rule.RuleContext, block: ParsedStyleBlock, rule: StyleRule, node: selectorParser.Node) {
  const start = block.getRange(rule)[0] + node.sourceIndex
  return {
    start: context.sourceCode.getLocFromIndex(start),
    end: context.sourceCode.getLocFromIndex(start + node.toString().trim().length),
  }
}
