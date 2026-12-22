import type { Rule } from 'eslint'
import type { Rule as StyleRule } from 'postcss'
import type { ParsedStyleBlock } from '../parser'
import { isExternal, selectorLoc, visitSelectors } from '../selectors'

function expand(context: Rule.RuleContext, block: ParsedStyleBlock, rule: StyleRule) {
  const parent = rule.parent
  if (parent?.type !== 'rule' || parent.parent?.type !== 'root' || parent.last !== rule)
    return
  if (!/^\.[a-z_][\w-]*$/i.test(parent.selector) || !/^&(?:-|__)[\w-]+$/.test(rule.selector))
    return
  if (parent.nodes.some(node => node !== rule && node.type !== 'decl' && node.type !== 'comment')
    || rule.nodes.some(node => node.type !== 'decl' && node.type !== 'comment')) {
    return
  }

  const text = context.sourceCode.text
  const range = block.getRange(parent)
  const [start, end] = block.getRange(rule)
  const raw = text.slice(...range)
  // Moving Sass expressions or changing indentation inside strings can change their values.
  if (/[$@]|#\{|\\\r?\n/.test(raw) || raw.split('&').length !== 2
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
  return (fixer: Rule.RuleFixer) => fixer.replaceTextRange(range, replacement)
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
      if (block.lang !== 'scss')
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
