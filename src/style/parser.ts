import type { AST, Rule, SourceCode } from 'eslint'
import type { Node, Root } from 'postcss'
import type { AST as VueAST } from 'vue-eslint-parser'
import postcss from 'postcss'
import less from 'postcss-less'
import scss from 'postcss-scss'

export const plainParser = {
  meta: { name: 'jacob-style-plain' },
  parse(text: string): AST.Program {
    const lines = text.split(/\r\n|[\r\n\u2028\u2029]/u)
    return {
      type: 'Program',
      sourceType: 'module',
      body: [],
      tokens: [],
      comments: [],
      range: [0, text.length],
      loc: {
        start: { line: 1, column: 0 },
        end: { line: lines.length, column: lines.at(-1)!.length },
      },
    }
  },
}

type Language = 'css' | 'pcss' | 'scss' | 'less'

function parseBlock(sourceCode: SourceCode, lang: Language, start: number, end: number) {
  const text = sourceCode.text.slice(start, end)
  const syntax = lang === 'less' ? less : lang === 'scss' || text.includes('//') ? scss : postcss
  let root: Root
  try {
    root = syntax.parse(text, { from: undefined })
  }
  catch {
    return
  }

  // PostCSS offsets are block-relative and end-exclusive, unlike its end columns.
  function getRange(node: Node): AST.Range {
    const { start: first, end: last } = node.source!
    return [start + first!.offset, start + last!.offset]
  }

  function getLoc(node: Node): AST.SourceLocation {
    const [from, to] = getRange(node)
    return { start: sourceCode.getLocFromIndex(from), end: sourceCode.getLocFromIndex(to) }
  }

  return { root, lang, text, start, end, getRange, getLoc }
}

export type ParsedStyleBlock = NonNullable<ReturnType<typeof parseBlock>>
const cache = new WeakMap<SourceCode, ParsedStyleBlock[]>()

function vueBlocks(sourceCode: SourceCode) {
  const services: { getDocumentFragment?: () => VueAST.VDocumentFragment | null } = sourceCode.parserServices
  const blocks: ParsedStyleBlock[] = []
  for (const node of services.getDocumentFragment?.()?.children ?? []) {
    if (node.type !== 'VElement' || node.name !== 'style' || !node.endTag)
      continue
    const attr = node.startTag.attributes.find(a => !a.directive && a.key.name === 'lang')
    const lang = attr?.value?.type === 'VLiteral' ? attr.value.value.toLowerCase() : 'css'
    if (lang !== 'css' && lang !== 'pcss' && lang !== 'scss' && lang !== 'less')
      continue
    const block = parseBlock(sourceCode, lang, node.startTag.range[1], node.endTag.range[0])
    if (block)
      blocks.push(block)
  }
  return blocks
}

export function getParsedStyleBlocks({ sourceCode, filename }: Pick<Rule.RuleContext, 'sourceCode' | 'filename'>): readonly ParsedStyleBlock[] {
  const cached = cache.get(sourceCode)
  if (cached)
    return cached

  const ext = filename.split('.').at(-1)?.toLowerCase()
  let blocks: ParsedStyleBlock[]
  if (ext === 'vue') {
    blocks = vueBlocks(sourceCode)
  }
  else {
    const lang = ext === 'less' || ext === 'css' || ext === 'pcss' ? ext : 'scss'
    const block = parseBlock(sourceCode, lang, 0, sourceCode.text.length)
    blocks = block ? [block] : []
  }
  cache.set(sourceCode, blocks)
  return blocks
}
