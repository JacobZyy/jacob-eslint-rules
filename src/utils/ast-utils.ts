import type { Rule } from 'eslint'

export type ProgramNode = Parameters<NonNullable<Rule.RuleListener['Program']>>[0]
export type BlockNode = Parameters<NonNullable<Rule.RuleListener['BlockStatement']>>[0]
export type SwitchCaseNode = Parameters<NonNullable<Rule.RuleListener['SwitchCase']>>[0]
export type StatementList = ProgramNode['body'] | BlockNode['body'] | SwitchCaseNode['consequent']

export interface AstLikeNode {
  [key: string]: unknown
  type: string
}

export interface UnwrapAstOptions {
  chain?: boolean
  ts?: boolean
}

const TS_WRAPPER_TYPES = new Set([
  'TSAsExpression',
  'TSInstantiationExpression',
  'TSNonNullExpression',
  'TSSatisfiesExpression',
  'TSTypeAssertion',
])

export function asAstLike(value: unknown): AstLikeNode | null {
  if (typeof value !== 'object' || value === null || !('type' in value))
    return null
  return typeof value.type === 'string'
    ? value as AstLikeNode
    : null
}

export function unwrapAst(node: AstLikeNode, options: UnwrapAstOptions = {}): AstLikeNode {
  let current = node
  while (
    (options.chain && current.type === 'ChainExpression')
    || (options.ts && TS_WRAPPER_TYPES.has(current.type))
  ) {
    const inner = asAstLike(current.expression)
    if (inner === null)
      break
    current = inner
  }
  return current
}

export function isIdentifierMemberChain(
  rawExpr: AstLikeNode,
  rootName: string,
  options: UnwrapAstOptions = { chain: true },
): boolean {
  let current = unwrapAst(rawExpr, options)
  let depth = 0

  while (current.type === 'MemberExpression') {
    if (current.computed)
      return false
    const prop = asAstLike(current.property)
    if (prop === null || prop.type !== 'Identifier')
      return false

    const obj = asAstLike(current.object)
    if (obj === null)
      return false

    depth += 1
    current = unwrapAst(obj, options)
  }

  return depth > 0 && current.type === 'Identifier' && current.name === rootName
}

export function collectExportedNames(program: ProgramNode): Set<string> {
  const exported = new Set<string>()
  for (const stmt of program.body) {
    const stmtExportKind = 'exportKind' in stmt
      ? stmt.exportKind
      : undefined
    if (stmtExportKind === 'type')
      continue

    if (stmt.type === 'ExportNamedDeclaration' && stmt.source === null && stmt.declaration === null) {
      for (const spec of stmt.specifiers) {
        const specExportKind = 'exportKind' in spec
          ? spec.exportKind
          : undefined
        if (spec.type === 'ExportSpecifier' && specExportKind !== 'type' && spec.local.type === 'Identifier')
          exported.add(spec.local.name)
      }
      continue
    }

    if (stmt.type === 'ExportDefaultDeclaration' && stmt.declaration.type === 'Identifier')
      exported.add(stmt.declaration.name)
  }
  return exported
}

export function forEachStatementList(create: (statements: StatementList) => void): Rule.RuleListener {
  return {
    BlockStatement(node) {
      create(node.body)
    },
    Program(node) {
      create(node.body)
    },
    SwitchCase(node) {
      create(node.consequent)
    },
  }
}

export function staticMemberName(node: Extract<Rule.Node, { type: 'CallExpression' }>['callee']) {
  if (node.type !== 'MemberExpression')
    return
  const { computed, property } = node
  if (!computed && property.type === 'Identifier')
    return property.name
  if (computed && property.type === 'Literal' && typeof property.value === 'string')
    return property.value
}
