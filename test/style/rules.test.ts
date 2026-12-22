import { Linter } from 'eslint'
import { expect, it } from 'vitest'
import * as vueParser from 'vue-eslint-parser'
import { createStyleConfigs, plainParser, stylePlugin, styleRules } from '../../src/style'

function config(filename: string, rules?: Linter.RulesRecord) {
  const [base] = createStyleConfigs({ rules })
  return filename.endsWith('.vue')
    ? [{ ...base, files: ['**/*.vue'], languageOptions: { parser: vueParser } }]
    : [base]
}

function lint(code: string, filename = 'a.scss', rules?: Linter.RulesRecord) {
  return new Linter().verify(code, config(filename, rules), { filename })
}

function fix(code: string, filename = 'a.scss') {
  return new Linter().verifyAndFix(code, config(filename), { filename })
}

it('registers four problem rules with the plain parser', () => {
  expect(stylePlugin.rules).toBe(styleRules)
  expect(Object.values(styleRules).map(rule => rule.meta?.type)).toEqual(Array.from({ length: 4 }).fill('problem'))
  expect(createStyleConfigs()[0].languageOptions?.parser).toBe(plainParser)
})

it.each(['css', 'scss', 'less'])('checks standalone %s', (ext) => {
  expect(lint('.title {} .product-card > img {}', `x.${ext}`).map(m => m.messageId)).toEqual(['prefix', 'chain', 'bare'])
  expect(lint('.product-card-item.is-active:hover, .has-icon { @apply flex text-sm; } html, body {}', `x.${ext}`)).toEqual([])
})

it.each([':deep', '::v-deep', ':global'])('skips only the contents of %s', (pseudo) => {
  expect(lint(`.product-card${pseudo}(.box > div) {}`)).toEqual([])
  expect(lint(`.box${pseudo}(.row span) {}`).map(m => m.messageId)).toEqual(['prefix'])
})

it.each([':deep(.z-stepper)', '::v-deep', '::v-deep .z-stepper', ':global(.box)', '.product-card /deep/ .box', '.product-card >>> .box'])('skips descendants of %s', (selector) => {
  expect(lint(`${selector} { .z-stepper__input { @media print { .row > span {} } } }`)).toEqual([])
})

it('keeps slotted class and tag checks and local compound state checks', () => {
  expect(lint(':slotted(.product-card) { .row > span {} } .pickup-day.active {}').map(m => m.messageId)).toEqual(['prefix', 'bare', 'prefix'])
})

it('allows states, transparent conditions and keyframes', () => {
  expect(lint(`.product-card {
    @media print { @supports (display: grid) { @layer base { @container card {
      &:hover, &:nth-child(odd), &:nth-child(2n + 1), &::after, &.is-open, &[hidden], &:deep(.x div) {}
    } } } }
  }
  :slotted(.product-card .product-title) {}
  @keyframes spin { from {} to {} }
  @-webkit-keyframes spin { from {} to {} }`)).toEqual([])
})

it('limits state depth independently of chains', () => {
  const code = '.product-card { &:hover { @media print { &::before {} } } }'
  expect(lint(code).map(m => m.messageId)).toEqual(['depth'])
  expect(lint(code, 'x.scss', { 'jacob-style/style-flat-selector': ['error', { maxDepth: 2 }] })).toEqual([])
  for (const selector of ['.product-title', '& .product-title', '& > .product-title', '& ~ .product-title', '& + .product-title'])
    expect(lint(`.product-card { ${selector} {} }`).map(m => m.messageId)).toEqual(['chain'])
})

it('checks class spelling and supports exact, regex and tag exceptions', () => {
  const code = '.title, .myTitle, .my_title, span, html {}'
  expect(lint(code).map(m => m.messageId)).toEqual(['prefix', 'prefix', 'prefix', 'bare'])
  expect(lint(code, 'x.css', {
    'jacob-style/style-require-prefixed-class': ['error', { ignoreClasses: ['title'], ignorePatterns: ['^my'] }],
    'jacob-style/style-no-bare-tag-selector': ['error', { ignoreTags: ['span'] }],
  }).map(m => m.message)).toEqual([expect.stringContaining('html')])
})

it.each(['-title', '__title', '--active'])('lifts %s preserving comments and order', (suffix) => {
  const code = `.product-card {
  color: red;
  &${suffix} {
    /* keep */
    color: blue;
  }
}`
  const messages = suffix === '-title' ? [] : [expect.objectContaining({ messageId: 'prefix' })]
  expect(fix(code)).toEqual({ fixed: true, messages, output: `.product-card {
  color: red;
}
.product-card${suffix} {
  /* keep */
  color: blue;
}` })
})

it('lifts consecutive siblings in source order after declarations', () => {
  const code = '.product-card { color: red; &-title {} &__icon {} &--large {} }'
  expect(fix(code).output).toBe('.product-card { color: red; } .product-card-title {} .product-card__icon {} .product-card--large {}')
  expect(fix('.product-card { &-title {} &-icon {} }').output).toBe('.product-card-title {} .product-card-icon {}')
})

it('keeps same-element pseudo selectors inside the lifted rule', () => {
  const states = '&:after, &:before { color: red } &:hover, &:focus, &::after {}'
  expect(fix(`.custom-stepper { &--disabled { ${states} } }`).output).toBe(`.custom-stepper--disabled { ${states} }`)
})

it.each([
  '.product-card, .other-card { &-title {} }',
  '.product-card { &-title, &-icon {} }',
  '.product-card { &-title {} color: red; }',
  '.product-card { &-title {} color: red; &-icon {} }',
  '.product-card { &-title {} &:hover {} &-icon {} }',
  '.product-card { &-title { &:hover, & .icon {} } &-icon {} }',
  '.product-card { &-title { &:hover { content: &; } } }',
  '.product-card { &-title { @include colors; } &-icon {} }',
  '.product-card { &-#{$name} {} }',
  '.product-#{$type} { &-title {} }',
  '.product-card { @include colors; &-title {} }',
  '.product-card { &-title { content: &; } }',
  '@mixin card { .product-card { &-title {} } }',
  '@if $ok { .product-card { &-title {} } }',
  '@each $x in $xs { .product-card { &-title {} } }',
])('reports without fixing %s', (code) => {
  const messages = lint(code).filter(m => m.messageId === 'concat')
  expect(messages.length).toBeGreaterThan(0)
  expect(messages.every(m => !m.fix)).toBe(true)
})

it('fixes a single Vue block with CRLF and indentation', () => {
  const code = '<style scoped lang="scss">\r\n  .product-card {\r\n    &-title { color: red }\r\n  }\r\n</style>'
  expect(fix(code, 'App.vue').output).toBe('<style scoped lang="scss">\r\n  .product-card-title { color: red }\r\n</style>')
})

it('maps diagnostics and edits across Vue blocks', () => {
  const code = '<style>.box {}</style>\n<style lang="less">ul li {}</style>\n<style lang="scss">.product-card { &-title {} }</style>'
  expect(lint(code, 'App.vue').map(m => [m.line, m.messageId])).toEqual([[1, 'prefix'], [2, 'chain'], [2, 'bare'], [2, 'bare'], [3, 'concat']])
  expect(fix(code, 'App.vue').output).toBe(code.replace('.product-card { &-title {} }', '.product-card-title {}'))
})
