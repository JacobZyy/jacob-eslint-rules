import type { Rule } from 'eslint'
import type { Rule as StyleRule } from 'postcss'
import type { ParsedStyleBlock } from './parser'
import selectorParser from 'postcss-selector-parser'
import { getParsedStyleBlocks } from './parser'

export const stringList = { type: 'array', items: { type: 'string' } } as const
export const keyframes = /(?:^|-)keyframes$/i

const cache = new WeakMap<StyleRule, selectorParser.Root>()

export function parseSelectorText(text: string) {
  try {
    return selectorParser().astSync(text)
  }
  catch {
    // Preprocessor syntax may not be a CSS selector.
  }
}

export function parseSelector(rule: StyleRule) {
  const cached = cache.get(rule)
  if (cached)
    return cached
  const ast = parseSelectorText(rule.raws.selector?.raw ?? rule.selector)
  if (ast)
    cache.set(rule, ast)
  return ast
}

// At-rules don't introduce a selector. Keyframe steps aren't selectors at all.
export function getRuleChain(rule: StyleRule) {
  const chain = [rule]
  for (let parent = rule.parent; parent && parent.type !== 'root'; parent = parent.parent) {
    if (parent.type === 'atrule' && keyframes.test(parent.name))
      return []
    if (parent.type === 'rule')
      chain.push(parent)
  }
  return chain.reverse()
}

export function visitSelectors(context: Rule.RuleContext, visit: (rule: StyleRule, block: ParsedStyleBlock, ast: selectorParser.Root, depth: number) => void): Rule.RuleListener {
  return {
    Program() {
      for (const block of getParsedStyleBlocks(context)) {
        block.root.walkRules((rule) => {
          const chain = getRuleChain(rule)
          if (!chain.length)
            return
          const ast = parseSelector(rule)
          if (ast)
            visit(rule, block, ast, chain.length - 1)
        })
      }
    },
  }
}

export function isDeepBoundary(node: selectorParser.Node, slotted = false) {
  return (node.type === 'combinator' && ['>>>', '/deep/'].includes(node.value))
    || (node.type === 'pseudo' && (['::v-deep', ':deep'].includes(node.value) || (slotted && node.value === ':slotted')))
}

export function localPrefix(selector: selectorParser.Selector, slotted = true) {
  const boundary = selector.nodes.findIndex(node => isDeepBoundary(node, slotted))
  if (boundary < 0)
    return selector.nodes
  const prefix = selector.nodes.slice(0, boundary).filter(node => node.type !== 'comment')
  // The edge into :deep and a bare & referring to its container add no local nesting.
  if (prefix.at(-1)?.type === 'combinator')
    prefix.pop()
  return prefix.length === 1 && prefix[0].type === 'nesting' ? [] : prefix
}

export function isExternalTarget(selector: selectorParser.Selector, slotted = false) {
  const last = selector.nodes.findLast(node => node.type !== 'comment')
  return (last?.type === 'pseudo' && last.value === ':global')
    || selector.nodes.some(node => isDeepBoundary(node, slotted))
}

export function hasExternalAncestor(rule: StyleRule, slotted = false) {
  for (let parent = rule.parent; parent && parent.type !== 'root'; parent = parent.parent) {
    if (parent.type !== 'rule')
      continue
    // A shared child still applies locally if any parent branch is local.
    if (parseSelector(parent)?.nodes.every(selector => isExternalTarget(selector, slotted)))
      return true
  }
  return false
}

export function isExternal(node: selectorParser.Node, slotted = false) {
  // A functional pseudo to the right of :deep also has external arguments.
  // Move up through pseudos without crossing comma-separated selector lists.
  let current = node
  while (true) {
    for (let sibling: selectorParser.Node | undefined = current; sibling; sibling = sibling.prev()) {
      if (isDeepBoundary(sibling, slotted))
        return true
    }
    const pseudo = current.parent?.parent
    if (!selectorParser.isPseudo(pseudo))
      return false
    if ([':global', ':lang', ':dir', ':nth-child', ':nth-last-child', ':nth-of-type', ':nth-last-of-type'].includes(pseudo.value))
      return true
    current = pseudo
  }
}

export function selectorLoc(context: Rule.RuleContext, block: ParsedStyleBlock, rule: StyleRule, node: selectorParser.Node) {
  const start = block.getRange(rule)[0] + node.sourceIndex
  return {
    start: context.sourceCode.getLocFromIndex(start),
    end: context.sourceCode.getLocFromIndex(start + node.toString().trim().length),
  }
}
