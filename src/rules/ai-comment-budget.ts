import type { Rule } from 'eslint'

type CommentNode = ReturnType<Rule.RuleContext['sourceCode']['getAllComments']>[number]

const MAX_COMMENT_LINES = 6
const MAX_COMMENT_WORDS = 50
const MAX_COMMENT_CHARS = 180

const DIRECTIVE_PATTERN = /^(?:eslint(?:-disable(?:-next-line|-line)?|-enable|-env)?|global|exported|@ts-(?:expect-error|ignore|nocheck|check)|prettier-ignore|biome-ignore|oxlint-disable|(?:v8|c8|istanbul)\s+ignore|@?vite-ignore|@jsx\b|@jsxImportSource\b|webpackChunkName\b|[@#]__PURE__|@__NO_SIDE_EFFECTS__|#?(?:end)?region\b|\/<reference\b|SPDX-License-Identifier:|@license\b|@preserve\b|Copyright\b)/i

const CODE_LINE_PATTERNS = [
  /^(?:import|export)\s+(?:type\s+)?(?:\{[^}]*\}|\*\s+as\s+[\w$]+|[\w$]+)\s+from\s+['"][^'"]+['"];?$/,
  /^import\s+['"][^'"]+['"];?$/,
  /^export\s+(?:default\s+)?(?:async\s+)?(?:const|let|var|function|class|interface|type|enum)\b/,
  /^(?:const|let|var)\s+(?:\{[^}]+\}|\[[^\]]+\]|[\w$]+)(?:\s*=|\s*:[^=]+=)\s*\S.*$/,
  /^(?:export\s+)?(?:async\s+)?function\*?\s+(?:[\w$]+\s*)?\([^)]*\)(?:\s*\{|\s*:[^{]+\{)$/,
  /^(?:if|else\s+if|for|while|switch)\s*\(.+\)\s*\{$/,
  /^(?:else|try|finally|catch(?:\s*\([^)]*\))?)\s*\{$/,
  /^(?:return|throw)\s+(?:null|undefined|true|false|\[\]|\{\}|-?\d+|['"`].*['"`]|[\w$.?]+\([^)]*\));?$/,
  /^(?:return|throw|await)\b.+;$/,
  /^(?:await\s+)?[\w$]+(?:\.[\w$]+|\?\.\w+)+\([^)]*\);?$/,
  /^(?:await\s+)?[\w$]+\(\s*[{[]$/,
  /^(?:type|interface)\s+[A-Z][\w$]*(?:<[^>]+>)?\s*(?:=|\{)/,
  /^<\/?[A-Z][\w.]*(?:\s[^>]*)?\/?>$/,
  /^<\/[a-z][\w-]*>$/,
  /^debugger;?$/,
]

function isJsDocComment(comment: CommentNode): boolean {
  return comment.type === 'Block' && comment.value.startsWith('*')
}

function isDirectiveComment(comment: CommentNode): boolean {
  const value = comment.value.trim()
  if (!value)
    return false
  if (comment.loc?.start.line === 1 && value.startsWith('!'))
    return true
  return DIRECTIVE_PATTERN.test(value)
}

function isExemptComment(comment: CommentNode): boolean {
  const commentType: string = comment.type
  return commentType === 'Shebang' || isJsDocComment(comment) || isDirectiveComment(comment)
}

function isStandaloneLineComment(comment: CommentNode, lines: string[]): boolean {
  if (comment.type !== 'Line' || !comment.loc)
    return false
  const lineText = lines[comment.loc.start.line - 1] ?? ''
  return lineText.slice(0, comment.loc.start.column).trim().length === 0
}

function canMergeAdjacentLines(prev: CommentNode, curr: CommentNode, sourceLines: string[]): boolean {
  if (prev.type !== 'Line' || curr.type !== 'Line' || !prev.loc || !curr.loc)
    return false
  if (curr.loc.start.line !== prev.loc.end.line + 1)
    return false
  if (!isStandaloneLineComment(prev, sourceLines) || !isStandaloneLineComment(curr, sourceLines))
    return false
  return curr.loc.start.column === prev.loc.start.column
}

function groupComments(comments: CommentNode[], sourceLines: string[]): CommentNode[][] {
  const groups: CommentNode[][] = []
  let current: CommentNode[] = []

  for (const comment of comments) {
    if (isExemptComment(comment)) {
      if (current.length > 0) {
        groups.push(current)
        current = []
      }
      continue
    }

    const last = current.at(-1)
    if (last && canMergeAdjacentLines(last, comment, sourceLines)) {
      current.push(comment)
      continue
    }

    if (current.length > 0)
      groups.push(current)
    current = [comment]
  }

  if (current.length > 0)
    groups.push(current)

  return groups
}

function extractNormalizedLines(group: CommentNode[]): string[] {
  const lines: string[] = []
  for (const comment of group) {
    for (const rawLine of comment.value.split('\n')) {
      const cleaned = comment.type === 'Block'
        ? rawLine.replace(/^\s*\*\s?/, '').trim()
        : rawLine.trim()
      if (cleaned.length > 0)
        lines.push(cleaned)
    }
  }
  return lines
}

function stripUrlsAndInlineCode(text: string): string {
  return text
    .replaceAll(/https?:\/\/\S+/g, 'url')
    .replaceAll(/`[^`]+`/g, 'code')
}

function countBudgetMetrics(lines: string[]) {
  const combined = stripUrlsAndInlineCode(lines.join(' '))
  const words = combined.trim().split(/\s+/).filter(Boolean).length
  const chars = combined.replaceAll(/\s+/g, '').length
  return { chars, lineCount: lines.length, words }
}

function hasCommentedOutCode(lines: string[]): boolean {
  let codeMatches = 0
  let hasClosingBrace = false

  for (const line of lines) {
    if (line.startsWith('`') || /^[\u4E00-\u9FA5\w\s]+[:：]\s*`/.test(line))
      continue

    if (/^[}\])]+;?$/.test(line)) {
      hasClosingBrace = true
      continue
    }

    if (CODE_LINE_PATTERNS.some(pattern => pattern.test(line)))
      codeMatches += 1
  }

  if (codeMatches > 0)
    return true

  return hasClosingBrace && lines.length > 1 && lines.some(line => /[({[]$/.test(line))
}

function buildGroupLoc(group: CommentNode[]) {
  const first = group[0]?.loc
  const last = group.at(-1)?.loc
  if (!first || !last)
    return undefined
  return { end: last.end, start: first.start }
}

export const ruleAICommentBudget: Rule.RuleModule = {
  create(context) {
    return {
      Program() {
        const groups = groupComments(context.sourceCode.getAllComments(), context.sourceCode.lines)

        for (const group of groups) {
          const lines = extractNormalizedLines(group)
          if (lines.length === 0)
            continue

          const loc = buildGroupLoc(group)
          if (!loc)
            continue

          if (hasCommentedOutCode(lines)) {
            context.report({
              loc,
              messageId: 'commentedOutCode',
            })
            continue
          }

          const { chars, lineCount, words } = countBudgetMetrics(lines)
          if (lineCount > MAX_COMMENT_LINES || words > MAX_COMMENT_WORDS || chars > MAX_COMMENT_CHARS) {
            context.report({
              data: { detail: `${lineCount} 行 / ${words} 词 / ${chars} 字` },
              loc,
              messageId: 'commentTooLong',
            })
          }
        }
      },
    }
  },
  meta: {
    docs: {
      description: 'Enforce concise prose comment budgets and disallow commented-out code in non-JSDoc comments',
    },
    messages: {
      commentedOutCode: '[AI-Hook] 禁止保留被注释掉的代码；请直接删除无用代码。',
      commentTooLong: '[AI-Hook] 注释过长（{{detail}}）；请精简为短句或提炼清晰命名，仅保留非显而易见的意图说明。',
    },
    schema: [],
    type: 'problem',
  },
}
