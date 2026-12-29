import type { Linter } from 'eslint'
import { describe, expect, it } from 'vitest'
import { lint } from './lint'

const flat = 'jacob-style/style-flat-selector'
const budget = 'jacob-style/style-selector-budget'

function check(code: string, rules?: Linter.RulesRecord) {
  return lint(code, 'card.scss', { 'jacob-style/style-require-prefixed-class': 'off', ...rules })
    .map(m => [m.ruleId, m.messageId])
}

describe('scoped Vue selector boundaries (Case A–M)', () => {
  it.each([
    ':deep(.z-popup .z-popup__body) {}',
    ':deep(.z-popup) .z-popup__body {}',
    ':deep(.z-popup) > .z-popup__body {}',
    '.model-popup:deep(.z-popup__body) {}',
    '.model-popup :deep(.z-popup) .z-popup__body {}',
    '.model-popup > :deep(.z-popup) .z-popup__body {}',
    '.model-popup { :deep(.z-popup) { .z-popup__body { span {} } } }',
    '.model-popup { & :deep(.z-popup) > .z-popup__body {} }',
    '.model-popup { > :deep(.z-popup__body) {} }',
    '.model-popup { &:hover { :deep(.z-popup) { #box .bar span {} } } }',
    '.model-popup { &.is-open { & > :deep(.z-popup__body) {} } }',
    '.model-popup { &.is-open { &:deep(.icon) {} } }',
    '.model-popup > ::v-deep(.z-popup) .z-popup__body {}',
    '.model-popup { ::v-deep .z-popup { .z-popup__body {} } }',
    '.model-popup { & >>> .z-popup .z-popup__body {} }',
    '.model-popup { & /deep/ .z-popup .z-popup__body {} }',
    '.model-popup :slotted(.popup-item .item-label) {}',
    '.model-popup { > :slotted(.popup-item) { .item-label .item-icon {} } }',
    ':global(#box .z-popup .z-popup__body) {}',
    ':global(.z-popup) { .z-popup__body { #box span {} } }',
  ])('allows %s', (code) => {
    expect(lint(code)).toEqual([])
  })

  it.each([
    '.model-popup :global(.z-popup) {}',
    '.model-popup > :global(.z-popup) {}',
    '.model-popup { :global(.z-popup) { .z-popup__body {} } }',
    '.model-popup { &:global(.z-popup) {} }',
    '.model-popup .popup-item :global(.z-popup) {}',
  ])('rejects a local container around :global once in %s', (code) => {
    expect(lint(code).map(m => [m.ruleId, m.messageId])).toEqual([[budget, 'scopedGlobal']])
  })

  it('checks only local branches and the prefix left of the boundary', () => {
    expect(check('.a .b .c :deep(#id) {}')).toEqual([[budget, 'segments']])
    expect(check('.a .b :deep(#id) { .c {} }')).toEqual([[flat, 'chain']])
    expect(check('.a.is-b:focus:hover > :slotted(.x) {}')).toEqual([[budget, 'specificity']])
    expect(check(':deep(.ext), .a { .b {} }')).toEqual([[flat, 'chain']])
    expect(check(':global(.ext), .a { .b .c {} }')).toEqual([[budget, 'segments']])
  })
})

it.each([
  '.card .card-title {}',
  '.card > .card-title {}',
  '.card { .card-title {} }',
  '.card { @media print { & .card-title {} } }',
  '.card { & > .card-title:hover::before {} }',
  '.card { > .card-title {} }',
])('reports one static parent-child relationship in %s', (code) => {
  expect(check(code)).toEqual([[flat, 'chain']])
})

it('explains the alternatives for static children, states and overrides', () => {
  const [message] = lint('.product-card .card-title {}')
  for (const example of ['独立类名', '.card { &.is-disabled { .card-title {} } }', '.submit-btn.zz-button', ':deep(...)', '勿用 !important'])
    expect(message.message).toContain(example)
})

it.each([
  '.card {} .card-title {}',
  '.card { &:hover, &.is-active, &::before, &[disabled] {} }',
  '.card { &.is-disabled { .card-title {} } }',
  '.card.is-disabled .card-title {}',
  '.card:hover > .card-title {}',
  '.card[disabled] .card-title {}',
  '.card { &:hover { @supports (display: grid) { & > .card-title {} } } }',
  '.card.is-active .card-title::before {}',
  '.card { &.is-active { .card-title { &::after {} } } }',
  '.card + .card-title, .card ~ .card-title {}',
  '.card { & + .card-title, & ~ .card-title {} }',
  '.submit-btn.zz-button {}',
  '.card:where(#app .disabled:hover):hover .card-title {}',
  '.card:is(.a.b, .c) {}',
  '.card:not(.a, .b):has(> .c) {}',
])('allows states, siblings and in-budget selectors in %s', (code) => {
  expect(check(code)).toEqual([])
})

it.each([
  ['#app .card {}', 'id'],
  ['.card #title {}', 'id'],
  ['.card:is(.x.y.z, #id) {}', 'id'],
  ['.card .card-title .card-icon {}', 'segments'],
  ['.card { &.is-disabled { .card-title .card-icon {} } }', 'segments'],
  ['.card + .card-title ~ .card-icon {}', 'segments'],
  ['.card .card-title.is-active:hover {}', 'specificity'],
  ['.card[open]:hover:focus::before {}', 'specificity'],
  ['.card:is(.a.b.c, .d) {}', 'specificity'],
  ['.card:not(.a.b, .c):hover {}', 'specificity'],
  ['.card:has(> .a.b.c) {}', 'specificity'],
  ['.card { &:hover { &.is-active { &[disabled] {} } } }', 'specificity'],
])('leaves %s to the budget rule alone', (code, messageId) => {
  expect(check(code)).toEqual([[budget, messageId]])
})

it('applies configured budgets without a duplicate flat-selector report', () => {
  expect(check('.a .b {}', { [budget]: ['error', { maxSegments: 1 }] })).toEqual([[budget, 'segments']])
  expect(check('.a > .b:hover {}', { [budget]: ['error', { maxSpecificity: [0, 2, 0] }] })).toEqual([[budget, 'specificity']])
  const relaxed: Linter.RulesRecord = { [budget]: ['error', { maxSegments: 3, maxSpecificity: [1, 4, 0] }] }
  expect(check('#app.a.b.c.d::before, .a .b .c {}', relaxed)).toEqual([])
  expect(check('#app .card-title, .card #title {}', relaxed)).toEqual([])
  expect(check('#app#page {}', relaxed)).toEqual([[budget, 'id']])
  expect(check('#app .a .b {}')).toEqual([[budget, 'id']])
  expect(check('.a .b {}')).toEqual([[flat, 'chain']])
})

it('matches ignorePatterns on local class names for each expanded branch', () => {
  const options = { ignorePatterns: ['^zz-'] }
  const rules: Linter.RulesRecord = { [flat]: ['error', options], [budget]: ['error', options] }
  expect(check('.zz-root { .child {} .a .b {} :global(.x) {} }', rules)).toEqual([])
  expect(check('.card { .zz-child, .card-title {} }', rules)).toEqual([[flat, 'chain']])
  expect(check('.zz-root, .card { .a .b {} }', rules)).toEqual([[budget, 'segments']])
  expect(check('.card .body :deep(.zz-child) {}', rules)).toEqual([[flat, 'chain']])
  expect(check('.card:has(.zz-child).active:hover {}', rules)).toEqual([])
  expect(check('.zz-root .child {}', { [budget]: ['error', options] })).toEqual([[flat, 'chain']])
})
