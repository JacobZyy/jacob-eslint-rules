import type { Rule } from 'eslint'
import type { Rule as StyleRule } from 'postcss'
import type { ParsedStyleBlock } from './parser'
import selectorParser from 'postcss-selector-parser'
import { getRuleChain, isDeepBoundary, isExternalTarget, localPrefix, parseSelector, parseSelectorText, visitSelectors } from './selectors'

type Node = selectorParser.Node
export type Specificity = [number, number, number]

export interface SelectorAnalysis {
  /** Expanded selector including the external tail. Metrics cover only the local part. */
  selector: string
  segments: number
  specificity: Specificity
  hasNestedGlobal: boolean
  isStaticParentChild: boolean
}

const maxSelectors = 256
const maxSelectorLength = 4096

function expandChild(selector: selectorParser.Selector, parents: string[], limit: number) {
  const text = selector.toString()
  if (text.length > maxSelectorLength)
    return []
  const offsets: number[] = []
  // Only substitute nesting tokens. An ampersand in a string or a comment is literal.
  selector.walkNesting((node) => {
    offsets.push(node.sourceIndex - selector.sourceIndex)
  })
  if (!offsets.length)
    return parents.slice(0, limit).map(parent => `${parent} ${text.trim()}`)

  let variants = ['']
  let start = 0
  for (const offset of offsets) {
    const part = text.slice(start, offset)
    // Each & can independently select a parent, as in ".a, .b { & + & {} }".
    const length = Math.min(limit, variants.length * parents.length)
    const next = Array.from({ length }, (_, i) =>
      variants[Math.floor(i / parents.length)] + part + parents[i % parents.length])
    variants = next.filter(prefix => prefix.length <= maxSelectorLength)
    if (!variants.length)
      return []
    start = offset + 1
  }
  return variants.map(prefix => (prefix + text.slice(start)).trim())
}

type Target = 'selector' | 'declaration'

function isExternalDeclaration(selector: selectorParser.Selector, topLevel: boolean) {
  return selector.nodes.some(node => isDeepBoundary(node))
    || (topLevel && selector.nodes.every(node => node.type === 'comment' || (node.type === 'pseudo' && node.value === ':global')))
}

export function expandSelectors(rule: StyleRule, target?: Target): string[] {
  let parents: string[] = []
  for (const current of getRuleChain(rule)) {
    const ast = parseSelector(current)
    if (!ast)
      return []
    const expanded: string[] = []
    for (const selector of ast.nodes) {
      // Check the local prefix at the boundary itself, then drop just that
      // branch for descendants. Declarations already belong to the target.
      if (target === 'selector' && current !== rule && isExternalTarget(selector, true))
        continue
      if (target === 'declaration' && isExternalDeclaration(selector, !parents.length))
        continue
      const variants = parents.length
        ? expandChild(selector, parents, maxSelectors - expanded.length)
        : [selector.toString().trim()]
      // Repeated "& &" can grow exponentially even with just one parent.
      for (const variant of variants) {
        if (variant.length <= maxSelectorLength)
          expanded.push(variant)
      }
      if (expanded.length === maxSelectors)
        break
    }
    if (!expanded.length)
      return []
    parents = expanded
  }
  return parents
}

function maxSpecificity(args: Node[][]): Specificity {
  let max: Specificity = [0, 0, 0]
  for (const nodes of args) {
    const weight = specificity(nodes)
    const difference = weight[0] - max[0] || weight[1] - max[1] || weight[2] - max[2]
    if (difference > 0)
      max = weight
  }
  return max
}

function pseudoSpecificity(node: selectorParser.Pseudo): Specificity {
  const name = node.value.toLowerCase()
  if (name === ':where' || name === ':global')
    return [0, 0, 0]
  if ([':is', ':not', ':has'].includes(name))
    return maxSpecificity(node.nodes.map(selector => selector.nodes))
  if (name === ':nth-child' || name === ':nth-last-child') {
    const [first, ...rest] = node.nodes
    const of = first?.nodes.findIndex(n => n.type === 'tag' && n.value.toLowerCase() === 'of') ?? -1
    if (of >= 0) {
      const [a, b, c] = maxSpecificity([first.nodes.slice(of + 1), ...rest.map(s => s.nodes)])
      return [a, b + 1, c]
    }
  }
  return selectorParser.isPseudoElement(node) ? [0, 0, 1] : [0, 1, 0]
}

function specificity(nodes: Node[]): Specificity {
  const weight: Specificity = [0, 0, 0]
  for (const node of nodes) {
    if (isDeepBoundary(node, true))
      break
    if (node.type === 'id') {
      weight[0]++
    }
    else if (node.type === 'class' || node.type === 'attribute') {
      weight[1]++
    }
    else if (node.type === 'tag') {
      weight[2]++
    }
    else if (node.type === 'pseudo') {
      const [a, b, c] = pseudoSpecificity(node)
      weight[0] += a
      weight[1] += b
      weight[2] += c
    }
  }
  return weight
}

interface LocalSelector {
  nodes: Node[]
  hasNestedGlobal: boolean
  ignored: boolean
}

function localSelector(selector: selectorParser.Selector, patterns: RegExp[], target: Target = 'selector', insideLocal = false): LocalSelector {
  const nodes: Node[] = []
  let hasNestedGlobal = false
  let ignored = false
  let combinator: selectorParser.Combinator | undefined
  for (const node of localPrefix(selector, target === 'selector')) {
    if (node.type === 'comment')
      continue
    // Count a combinator only once it connects two local compounds.
    if (node.type === 'combinator') {
      combinator = node
      continue
    }
    if (node.type === 'class')
      ignored ||= patterns.some(pattern => pattern.test(node.value))
    if (node.type === 'pseudo') {
      const nested = insideLocal || nodes.length > 0
      if (node.value === ':global') {
        hasNestedGlobal ||= nested
        continue
      }
      // Pseudo arguments can contain library classes or :global, but their
      // combinators do not increase the outer selector's segment count.
      for (const argument of node.nodes) {
        const child = localSelector(argument, patterns, target, nested)
        hasNestedGlobal ||= child.hasNestedGlobal
        ignored ||= child.ignored
      }
    }
    if (combinator && nodes.length)
      nodes.push(combinator)
    combinator = undefined
    nodes.push(node)
  }
  return { nodes, hasNestedGlobal, ignored }
}

function isStaticParent(parent: Node[]) {
  return !parent.some(node => node.type === 'pseudo' || node.type === 'attribute')
    && parent.filter(node => node.type === 'class').length <= 1
}

/** Ignore a branch only when a local class matches a configured pattern. */
function analyze(rule: StyleRule, patterns: RegExp[], target?: Target): SelectorAnalysis[] {
  const results: SelectorAnalysis[] = []
  for (const text of expandSelectors(rule, target)) {
    const selector = parseSelectorText(text)?.first
    if (!selector)
      continue
    const { nodes, hasNestedGlobal, ignored } = localSelector(selector, patterns)
    if (ignored)
      continue
    const combinators = nodes.filter(node => node.type === 'combinator')
    const segments = nodes.length ? combinators.length + 1 : 0
    const isStaticParentChild = segments === 2 && [' ', '>'].includes(combinators[0].value)
      && isStaticParent(nodes.slice(0, nodes.indexOf(combinators[0])))
    results.push({ selector: text, segments, specificity: specificity(nodes), hasNestedGlobal, isStaticParentChild })
  }
  return results
}

export function analyzeSelectors(rule: StyleRule, options: { ignorePatterns?: readonly string[] } = {}) {
  return analyze(rule, options.ignorePatterns?.map(pattern => new RegExp(pattern)) ?? [])
}

const localAnalyses = new WeakMap<StyleRule, SelectorAnalysis[]>()

export function visitLocalSelectors(context: Rule.RuleContext, visit: (rule: StyleRule, block: ParsedStyleBlock, selectors: SelectorAnalysis[]) => void) {
  const ignorePatterns: string[] = context.options[0]?.ignorePatterns ?? []
  const patterns = ignorePatterns.map(pattern => new RegExp(pattern))
  return visitSelectors(context, (rule, block) => {
    let selectors = patterns.length ? undefined : localAnalyses.get(rule)
    if (!selectors) {
      selectors = analyze(rule, patterns, 'selector')
      if (!patterns.length)
        localAnalyses.set(rule, selectors)
    }
    visit(rule, block, selectors)
  })
}

export function hasLocalDeclarationTarget(rule: StyleRule, patterns: RegExp[]) {
  return expandSelectors(rule, 'declaration').some((text) => {
    if (!patterns.length)
      return true
    const selector = parseSelectorText(text)?.first
    return selector && !localSelector(selector, patterns, 'declaration').ignored
  })
}
