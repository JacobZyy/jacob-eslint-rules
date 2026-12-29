import type { Rule } from 'postcss'
import scss from 'postcss-scss'
import { expect, it } from 'vitest'
import { analyzeSelectors, expandSelectors } from '../../src/style/expand'

function lastRule(code: string) {
  const rules: Rule[] = []
  scss.parse(code).walkRules((rule) => {
    rules.push(rule)
  })
  return rules.at(-1)!
}

it('expands through at-rules and joins BEM suffixes to their class', () => {
  const rule = lastRule(`@mixin theme {
    .popup { @media print { @supports (display: grid) {
      &__body { @container card { @layer base { &.is-open { > .icon::before {} } } } }
    } } }
  }`)
  expect(analyzeSelectors(rule)).toEqual([{
    selector: '.popup__body.is-open > .icon::before',
    segments: 2,
    specificity: [0, 3, 1],
    hasNestedGlobal: false,
    isStaticParentChild: false,
  }])
})

it.each(['keyframes', '-webkit-keyframes', '-moz-keyframes'])('skips all rules inside @%s', (name) => {
  expect(analyzeSelectors(lastRule(`@media print { @${name} spin { from { .inner {} } } }`))).toEqual([])
})

it('expands independent parent references, implicit descendants and selector lists', () => {
  const rule = lastRule('.a, .b { & + &, .item, .theme &:is(.x, .y) {} }')
  expect(expandSelectors(rule)).toEqual([
    '.a + .a',
    '.a + .b',
    '.b + .a',
    '.b + .b',
    '.a .item',
    '.b .item',
    '.theme .a:is(.x, .y)',
    '.theme .b:is(.x, .y)',
  ])
})

it('substitutes only real nesting tokens, including inside functional pseudos', () => {
  const rule = lastRule('.card { [data-x="&"] :not(&) /* & */ > &__icon {} }')
  expect(expandSelectors(rule)).toEqual(['[data-x="&"] :not(.card) /* & */ > .card__icon'])
  expect(rule.selector).toContain(':not(&)')
})

it('bounds both Cartesian products and growth from repeated parent references', () => {
  const many = Array.from({ length: 40 }, (_, i) => `.item-${i}`).join(',')
  const products = expandSelectors(lastRule(`${many} { ${many} { & + & + & + & {} } }`))
  expect(products).toHaveLength(256)
  expect(products[0]).toBe(Array.from({ length: 4 }).fill('.item-0 .item-0').join(' + '))
  expect(expandSelectors(lastRule(`.x { ${'& & {'.repeat(20)}${'}'.repeat(21)}`))).toEqual([])
})

it.each([
  '.card :deep(.foo) .bar span {}',
  '.card > :deep(.foo) > .bar {}',
  '.card:deep() .bar {}',
  '.card ::v-deep .foo {}',
  '.card::v-deep(.foo) #bar {}',
  '.card >>> .foo .bar {}',
  '.card /deep/ .foo .bar {}',
  '.card > :slotted(.foo) .bar {}',
  '.card { @media print { :deep(.foo) { .bar {} } } }',
])('counts only one local compound in %s', (code) => {
  expect(analyzeSelectors(lastRule(code))).toMatchObject([{
    segments: 1,
    specificity: [0, 1, 0],
    hasNestedGlobal: false,
    isStaticParentChild: false,
  }])
})

it('retains local states and chains to the left of a boundary', () => {
  expect(analyzeSelectors(lastRule('.btn { &.is-disabled { :deep(.icon) {} } }'))[0])
    .toMatchObject({ segments: 1, specificity: [0, 2, 0] })
  expect(analyzeSelectors(lastRule('.card > .btn :deep(.icon) :global(.foo) {}'))[0])
    .toMatchObject({ segments: 2, specificity: [0, 2, 0], isStaticParentChild: true, hasNestedGlobal: false })
  expect(analyzeSelectors(lastRule(':deep(.foo) .bar span {}'))[0])
    .toMatchObject({ segments: 0, specificity: [0, 0, 0] })
})

it.each(['.model-popup :global(.foo) {}', '.model-popup { :global(.foo) {} }', '.model-popup { &:global(.foo) {} }'])('detects a local container around :global in %s', (code) => {
  expect(analyzeSelectors(lastRule(code))[0]).toMatchObject({ hasNestedGlobal: true, segments: 1, specificity: [0, 1, 0] })
})

it('allows top-level :global and counts local siblings after it', () => {
  expect(analyzeSelectors(lastRule(':global(.foo), :global(.bar) .local span {}'))).toMatchObject([
    { hasNestedGlobal: false, segments: 0, specificity: [0, 0, 0] },
    { hasNestedGlobal: false, segments: 2, specificity: [0, 1, 1] },
  ])
})

it('keeps boundaries and local containers scoped to each pseudo argument', () => {
  const rule = lastRule('.card:has(:global(.box)), .card:is(:deep(.box) :global(.title), .body .label) {}')
  expect(analyzeSelectors(rule)).toMatchObject([
    { hasNestedGlobal: true, segments: 1, specificity: [0, 1, 0] },
    { hasNestedGlobal: false, segments: 1, specificity: [0, 3, 0] },
  ])
})

it.each([
  ['section#app.card[hidden]:hover > a::before', [1, 3, 3]],
  ['*.card:before', [0, 1, 1]],
  [':where(#app .card, a:hover) .label', [0, 1, 0]],
  ['.card:is(.a.b.c, #app, div#id)', [1, 1, 1]],
  ['.card:not(:where(#id), .a.b, span):hover', [0, 4, 0]],
  ['.card:has(> a:hover, .a .b)', [0, 3, 0]],
  [':is(:not(.a, #id), .b):has(.a, span.b)::after', [1, 1, 2]],
  ['.card:nth-child(2n + 1)', [0, 2, 0]],
  ['.card:nth-last-child(odd of .item, #featured)', [1, 2, 0]],
])('computes Level 4 specificity for %s', (selector, specificity) => {
  expect(analyzeSelectors(lastRule(`${selector} {}`))[0].specificity).toEqual(specificity)
})

it.each([
  ['.card .title', true],
  ['.card > .title:hover::after', true],
  ['section.card /* parent */ .title', true],
  ['.card:hover .title', false],
  ['.card:where(.active) .title', false],
  ['.card[open] .title', false],
  ['.card.is-disabled .title', false],
  ['.card.has-error .title', false],
  ['.card.card-compact .title', false],
  ['.card + .title', false],
  ['.card ~ .title', false],
  ['.card .body .title', false],
  ['.card:has(.body .title)', false],
])('classifies static parent-child selectors for %s', (selector, expected) => {
  expect(analyzeSelectors(lastRule(`${selector} {}`))[0].isStaticParentChild).toBe(expected)
})

it('matches ignorePatterns against local class names per expanded branch', () => {
  const options = { ignorePatterns: ['^z-', '^el-'] }
  const rule = lastRule('.z-card, .card { .el-input, .body, .title :deep(.z-icon) {} }')
  expect(analyzeSelectors(rule, options).map(result => result.selector)).toEqual(['.card .body', '.card .title :deep(.z-icon)'])
  expect(analyzeSelectors(lastRule('.card { :global(.el-input) {} }'), options)[0].hasNestedGlobal).toBe(true)
  expect(analyzeSelectors(lastRule('.card:has(> .z-input) {}'), options)).toEqual([])
})
