import type { AST, Rule, SourceCode } from 'eslint'
import type { AST as VueAST } from 'vue-eslint-parser'
import type { ProgramNode } from './utils/ast-utils'
import { asAstLike } from './utils/ast-utils'

type Statement = ProgramNode['body'][number]
type RangedStatement = Statement & { range: AST.Range }

export const VUE_MACROS_ORDER = [
  'error',
  {
    order: [
      'defineOptions',
      'defineProps',
      'defineEmits',
      'defineSlots',
    ],
  },
] satisfies ['error', { order: string[] }]

const TYPE_DECLARATIONS = new Set(['TSInterfaceDeclaration', 'TSTypeAliasDeclaration'])

// Match the declarations the Vue rule allows above the macro group.
const LEADING_STATEMENTS = new Set([
  ...TYPE_DECLARATIONS,
  'DebuggerStatement',
  'EmptyStatement',
  'ExportNamedDeclaration',
  'ImportDeclaration',
  'TSEnumDeclaration',
  'TSModuleDeclaration',
])

function containsRange(outer: AST.Range, inner: AST.Range | undefined): boolean {
  return inner !== undefined && inner[0] >= outer[0] && inner[1] <= outer[1]
}

function isLeadingStatement(node: Statement): boolean {
  if (LEADING_STATEMENTS.has(node.type) || asAstLike(node)?.declare === true)
    return true

  return node.type === 'ExpressionStatement'
    && node.expression.type === 'Literal'
    && node.expression.value === 'use strict'
}

function isTopLevelMacro(node: Extract<Rule.Node, { type: 'CallExpression' }>, name: string): boolean {
  const parent = node.parent
  const isWrappedProps = (
    name === 'defineProps'
    && parent.type === 'CallExpression'
    && parent.callee.type === 'Identifier'
    && parent.callee.name === 'withDefaults'
    && parent.arguments[0] === node
  )
  const statementParent = isWrappedProps ? parent.parent : parent

  if (statementParent.type === 'ExpressionStatement')
    return statementParent.parent.type === 'Program'

  return statementParent.type === 'VariableDeclarator'
    && statementParent.parent.parent?.type === 'Program'
}

function collectLateTypes(
  sourceCode: SourceCode,
  program: ProgramNode,
  statements: RangedStatement[],
  anchor: RangedStatement,
  macroTypes: AST.Range[],
) {
  const candidates = new Map<object, RangedStatement>()
  for (const statement of statements.slice(statements.indexOf(anchor) + 1)) {
    const declaration = statement.type === 'ExportNamedDeclaration'
      ? statement.declaration
      : statement
    if (declaration && TYPE_DECLARATIONS.has(declaration.type))
      candidates.set(declaration, statement)
  }

  const scope = sourceCode.scopeManager.acquire(program, true)
  const lateBindings = scope?.variables.flatMap(({ defs, references }) => defs.flatMap(({ node }) => {
    const start = node.range?.[0]
    return start !== undefined && start >= anchor.range[0]
      ? [
          { node, references, start },
        ]
      : []
  })) ?? []

  const types = new Set<RangedStatement>()
  const pendingRanges = macroTypes.map(range => ({ fromTypeDeclaration: false, range }))
  let canMoveTypes = true
  // Follow resolved references inside the types as well, so moving Props does not strand its base types.
  for (const { fromTypeDeclaration, range } of pendingRanges) {
    for (const { node, references, start } of lateBindings) {
      if (!references.some(({ identifier }) => containsRange(range, identifier.range)))
        continue

      const type = candidates.get(node)
      if (type && !types.has(type)) {
        types.add(type)
        pendingRanges.push({ fromTypeDeclaration: true, range: type.range })
      }
      // A type can depend on a runtime binding through typeof. Moving it ahead of that binding creates a new error.
      if (!type && fromTypeDeclaration && start < range[0])
        canMoveTypes = false
    }
  }

  return {
    canMoveTypes,
    declarations: statements.filter(statement => types.has(statement)),
  }
}

function getLeadingStart(sourceCode: SourceCode, node: RangedStatement): number {
  const previousLine = sourceCode.getTokenBefore(node)?.loc.end.line ?? 0
  const leadingComment = sourceCode.getCommentsBefore(node).find(comment =>
    (comment.loc?.start.line ?? 0) > previousLine,
  )
  return leadingComment?.range?.[0] ?? node.range[0]
}

function moveTypeDeclarations(sourceCode: SourceCode, anchor: RangedStatement, declarations: RangedStatement[], fixer: Rule.RuleFixer) {
  const start = getLeadingStart(sourceCode, anchor)
  const { line } = sourceCode.getLocFromIndex(start)
  const indent = /^[\t ]*/.exec(sourceCode.lines[line - 1])?.[0] ?? ''
  const newline = sourceCode.text.includes('\r\n')
    ? '\r\n'
    : '\n'
  const ranges = declarations.map((node): AST.Range => {
    const endLine = sourceCode.getLocFromIndex(node.range[1]).line
    const trailingComment = sourceCode.getCommentsAfter(node).findLast(comment => comment.loc?.start.line === endLine)
    return [
      getLeadingStart(sourceCode, node),
      trailingComment?.range?.[1] ?? node.range[1],
    ]
  })
  const separator = newline + indent
  const movedText = ranges.map(([from, to]) => sourceCode.text.slice(from, to)).join(separator)
  const removals = ranges.map(([from, to]) => {
    const { line: firstLine } = sourceCode.getLocFromIndex(from)
    const { column: endColumn, line: lastLine } = sourceCode.getLocFromIndex(to)
    const lineStart = sourceCode.getIndexFromLoc({ column: 0, line: firstLine })
    const before = sourceCode.text.slice(lineStart, from)
    const after = sourceCode.lines[lastLine - 1].slice(endColumn)
    if (!before.trim() && !after.trim() && lastLine < sourceCode.lines.length) {
      const nextLine = sourceCode.getIndexFromLoc({ column: 0, line: lastLine + 1 })
      return fixer.removeRange([lineStart, nextLine])
    }
    return fixer.replaceTextRange([from, to], newline)
  })

  return [
    fixer.insertTextBeforeRange([start, start], movedText + separator),
    ...removals,
  ]
}

function startsWithContinuation(token: AST.Token | null): boolean {
  const value = token?.value
  return value !== undefined && ('([.+-/<!`'.includes(value.charAt(0)) || value === 'as' || value === 'satisfies')
}

export function extendVueMacroOrder(upstream: Rule.RuleModule): Rule.RuleModule {
  return {
    create(context) {
      const visitors = upstream.create(context)
      const { sourceCode } = context
      const services: { getDocumentFragment?: () => VueAST.VDocumentFragment | null } = sourceCode.parserServices
      const script = services.getDocumentFragment?.()?.children.find(node =>
        node.type === 'VElement' && node.name === 'script'
        && node.startTag.attributes.some(attr => !attr.directive && attr.key.name === 'setup'),
      )
      if (!script)
        return visitors

      const options: { order?: string[] } | undefined = context.options[0]
      const order = options?.order ?? ['defineProps', 'defineEmits']
      const macroTypes: AST.Range[] = []

      return {
        ...visitors,
        CallExpression(node) {
          visitors.CallExpression?.(node)
          if (node.callee.type !== 'Identifier' || !('typeArguments' in node))
            return

          const { name } = node.callee
          if (name !== 'defineProps' && name !== 'defineEmits')
            return

          const typeArguments = node.typeArguments as { range: AST.Range } | undefined
          if (typeArguments && order.includes(name) && containsRange(script.range, node.range) && isTopLevelMacro(node, name))
            macroTypes.push(typeArguments.range)
        },
        'Program:exit': function (program) {
          const statements = program.body.filter((node): node is RangedStatement => containsRange(script.range, node.range))
          const anchor = macroTypes.length > 0
            ? statements.find(node => !isLeadingStatement(node))
            : undefined
          if (anchor) {
            const { canMoveTypes, declarations } = collectLateTypes(sourceCode, program, statements, anchor, macroTypes)
            if (declarations.length > 0) {
              // Deleting a declaration can make the next expression continue the preceding statement via ASI.
              const changesStatementBoundary = startsWithContinuation(sourceCode.getFirstToken(anchor))
                || declarations.some(node => node !== statements.at(-1) && startsWithContinuation(sourceCode.getTokenAfter(node)))
              context.report({
                fix: canMoveTypes && !changesStatementBoundary
                  ? fixer => moveTypeDeclarations(sourceCode, anchor, declarations, fixer)
                  : undefined,
                messageId: 'typesBeforeMacros',
                node: declarations[0],
              })
              // Let Vue sort the macros on the next pass, after their types are in place.
              return
            }
          }
          visitors['Program:exit']?.(program)
        },
      }
    },
    meta: {
      ...upstream.meta,
      docs: {
        description: 'Enforce Vue compiler macro order with props and emits types declared first',
      },
      messages: {
        ...upstream.meta?.messages,
        typesBeforeMacros: 'Declare the types used by `defineProps` and `defineEmits` before the compiler macros.',
      },
    },
  }
}
