import { expect, it } from 'vitest'
import { fix, lintRules } from '../rules/support'

function lint(name: string, code: string, options?: object) {
  return lintRules(code, 'example.ts', { [`jacob/no-${name}`]: options ? ['error', options] : 'error' })
}

function suggestion(name: string, code: string) {
  const messages = lint(name, code)
  expect(messages).toHaveLength(1)
  expect(messages[0].fix).toBeUndefined()
  const edit = messages[0].suggestions?.[0].fix
  if (edit) {
    const output = code.slice(0, edit.range[0]) + edit.text + code.slice(edit.range[1])
    expect(lint(name, output)).toEqual([])
    return output
  }
}

it('suggests optional conversion only for one ordinary argument', () => {
  const name = 'string-constructor'
  expect(lint(name, 'String(); new String(x); obj.String(x)')).toEqual([])
  for (const arg of ['x', 'a + b', '42', 'a ?? b', 'a as number']) {
    const receiver = arg === 'x' ? arg : `(${arg})`
    expect(suggestion(name, `String(${arg})`)).toBe(`${receiver}?.toString()`)
  }
  for (const arg of ['...args', 'a,b', '/* keep */ a'])
    expect(suggestion(name, `String(${arg})`)).toBeUndefined()
  expect(fix('String(null)', 'no-string-constructor').fixed).toBe(false)
  expect(suggestion(name, 'previous()\nString(42)')).toBeUndefined()
  expect(suggestion(name, 'String(x).key = 1')).toBeUndefined()
})

it('checks static array methods with replaceable defaults', () => {
  const name = 'empty-array-fallback-chain'
  for (const method of ['map', 'filter', 'forEach', 'some', 'every', 'find', 'findIndex', 'flatMap', 'reduce', 'slice', 'includes', 'join'])
    expect(lint(name, `(xs ?? []).${method}()`)).toHaveLength(1)
  expect(lint(name, '(xs || [])[\'map\'](f)')).toHaveLength(1)
  expect(lint(name, '(xs && []).map(f); (xs ?? [1]).map(f); (xs ?? [])[map](); xs?.map(f) ?? []')).toEqual([])
  expect(lint(name, '(xs ?? []).map(f); (xs ?? []).sort()', { methods: ['sort'] })[0].message).toContain('sort')
})

it('distinguishes direct null checks from ordinary conditions', () => {
  const name = 'ternary-undefined-branch'
  expect(lint(name, 'const a = [null == x ? undefined : x]; undefined !== x ? x : undefined; ok ? undefined : x').map(m => m.messageId)).toEqual(['nullish', 'nullish', 'conditional'])
  for (const test of ['typeof x === "string"', '"a" in obj', 'ok && x instanceof X', '!(typeof x === "number" || ok)'])
    expect(lint(name, `${test} ? x : undefined`)).toEqual([])
  expect(lint(name, 'const a = {x: ok ? x : undefined}; [ok ? undefined : x]; ok ? x : null')).toEqual([])
})

it('checks both TypeScript assertion syntaxes', () => {
  const name = 'double-type-assertion'
  expect(lint(name, 'x as unknown as T; x as any as T; <T><unknown>x; (<any>x) as T')).toHaveLength(4)
  expect(lint(name, 'x as T; x as A as B; x as unknown')).toEqual([])
})

it('removes only direct falsy defaults, preserving sequences and comments', () => {
  const name = 'redundant-falsy-fallback'
  for (const operator of ['??', '||']) {
    for (const value of ['""', '0', 'false', 'null', 'undefined', 'NaN'])
      expect(suggestion(name, `[x ${operator} ${value}].filter(Boolean)`)).toBe('[x].filter(Boolean)')
  }
  expect(suggestion(name, 'utils.joinText([(a(), b) ?? ""])')).toBe('utils.joinText([(a(), b)])')
  expect(suggestion(name, 'joinText([x /* keep */ || 0])')).toBeUndefined()
  expect(lint(name, 'joinText([x ?? 0]); obj["compact"]([x || false])', { filterFunctions: ['compact'] }).map(m => m.message)).toEqual([expect.stringContaining('compact')])
  expect(lint(name, 'joinText([x ?? 1, x && false, [y || 0]]); [x || 0].filter(f); other([x || 0])')).toEqual([])
  expect(fix('[x || 0].filter(Boolean)', 'no-redundant-falsy-fallback').fixed).toBe(false)
})
