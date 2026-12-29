import type { Rule } from 'eslint'
import type { Rule as StyleRule } from 'postcss'
import type { ParsedStyleBlock } from '../parser'
import { hasExternalAncestor, isExternal, selectorLoc, visitSelectors } from '../selectors'

function safeNestingCount(parent: StyleRule) {
  let count = 0
  for (const child of parent.nodes) {
    if (child.type === 'comment' || (child.type === 'decl' && !count))
      continue
    if (child.type !== 'rule' || !/^&(?:-|__)[\w-]+$/.test(child.selector))
      return
    count++
    for (const state of child.nodes) {
      if (state.type === 'decl' || state.type === 'comment')
        continue
      if (state.type !== 'rule' || !state.selectors.every(selector => /^&::?[\w-]+$/.test(selector))
        || state.nodes.some(node => node.type !== 'decl' && node.type !== 'comment')) {
        return
      }
      count += state.selectors.length
    }
  }
  return count
}

function expand(context: Rule.RuleContext, block: ParsedStyleBlock, rule: StyleRule) {
  const parent = rule.parent
  // Lift the last sibling first so each ESLint pass preserves source order.
  if (parent?.type !== 'rule' || parent.parent?.type !== 'root' || parent.last !== rule)
    return
  if (!/^\.[a-z_][\w-]*$/i.test(parent.selector))
    return
  const count = safeNestingCount(parent)
  if (!count)
    return

  const text = context.sourceCode.text
  const range = block.getRange(parent)
  const [start, end] = block.getRange(rule)
  const raw = text.slice(...range)
  // Moving Sass expressions or changing indentation inside strings can change their values.
  if (/[$@]|#\{|\\\r?\n/.test(raw) || raw.split('&').length !== count + 1
    || !text.startsWith(parent.selector, range[0]) || !text.startsWith(rule.selector, start)) {
    return
  }

  const indent = text.slice(text.lastIndexOf('\n', range[0] - 1) + 1, range[0]).match(/[ \t]*$/)![0]
  const before = rule.raws.before ?? ''
  const childIndent = before.split('\n').at(-1)!
  const newline = raw.includes('\r\n') ? '\r\n' : '\n'
  const gap = before.includes('\n') ? newline + indent : ' '
  let lifted = parent.selector + text.slice(start + 1, end)
  if (before.includes('\n') && childIndent.startsWith(indent)) {
    lifted = lifted.split(newline).map((line, index) =>
      index && line.startsWith(childIndent) ? indent + line.slice(childIndent.length) : line).join(newline)
  }
  const prefix = text.slice(range[0], start - before.length)
  const tail = text.slice(end, range[1])
  if (parent.nodes.length === 1 && !/^\s*\{$/.test(prefix.slice(parent.selector.length)))
    return
  if (prefix.includes('//') && !tail.includes('\n'))
    return
  if (!/^\s*\}$/.test(tail))
    return
  const replacement = parent.nodes.length === 1 ? lifted : prefix + tail + gap + lifted

  // A formatter can move a brace across whitespace in separate edits. Reserve
  // both margins so ESLint cannot apply just the other half of that move.
  let [from, to] = range
  while (from > block.start && /[ \t\r\n\f]/.test(text[from - 1]))
    from--
  while (to < block.end && /[ \t\r\n\f]/.test(text[to]))
    to++
  const preserved = text.slice(from, range[0]) + replacement + text.slice(range[1], to)
  return (fixer: Rule.RuleFixer) => fixer.replaceTextRange([from, to], preserved)
}

export const ruleStyleNoScssBemConcat: Rule.RuleModule = {
  meta: {
    type: 'problem',
    fixable: 'code',
    schema: [],
    messages: { concat: '请将 & 后缀拼接展开为独立的完整类名，方便从 HTML 全局搜索对应样式。' },
  },
  create(context) {
    return visitSelectors(context, (rule, block, ast) => {
      if (block.lang !== 'scss' || hasExternalAncestor(rule))
        return
      const selector = rule.raws.selector?.raw ?? rule.selector
      ast.walkNesting((node) => {
        if (isExternal(node) || !/^&(?:--?|__)(?:[\w-]|#\{)/.test(selector.slice(node.sourceIndex)))
          return
        context.report({ loc: selectorLoc(context, block, rule, node), messageId: 'concat', fix: expand(context, block, rule) })
      })
    })
  },
}
