import type { Rule } from 'eslint'
import { Linter } from 'eslint'
import scss from 'postcss-scss'
import { expect, it } from 'vitest'
import {
  createStyleConfigs,
  plainParser,
  ruleStyleFlatSelector,
  ruleStyleNoBareTagSelector,
  ruleStyleNoImportant,
  ruleStyleNoScssBemConcat,
  ruleStyleRequirePrefixedClass,
  ruleStyleSelectorBudget,
  stylePlugin,
  styleRules,
} from '../../src/style'
import { config, lint } from './lint'

function fix(code: string, filename = 'a.scss') {
  return new Linter().verifyAndFix(code, config(filename), { filename })
}

it('registers all six named rules with the plain parser and enables them by default', () => {
  const [styles] = createStyleConfigs()
  expect(stylePlugin.rules).toBe(styleRules)
  expect(styleRules).toEqual({
    'style-no-scss-bem-concat': ruleStyleNoScssBemConcat,
    'style-flat-selector': ruleStyleFlatSelector,
    'style-require-prefixed-class': ruleStyleRequirePrefixedClass,
    'style-no-bare-tag-selector': ruleStyleNoBareTagSelector,
    'style-selector-budget': ruleStyleSelectorBudget,
    'style-no-important': ruleStyleNoImportant,
  })
  for (const [name, rule] of Object.entries(styleRules)) {
    expect(rule.meta?.type).toBe('problem')
    expect(styles.rules?.[`jacob-style/${name}`]).toBe('error')
  }
  expect(styles.languageOptions?.parser).toBe(plainParser)
  expect(styles.plugins?.['jacob-style']).toBe(stylePlugin)
})

it.each(['css', 'scss', 'less'])('checks standalone %s', (ext) => {
  expect(lint('.title {} .product-card > img {}', `x.${ext}`).map(m => m.messageId)).toEqual(['prefix', 'chain', 'bare'])
  expect(lint('.product-card-item.is-active:hover, .has-icon { @apply flex text-sm; } html, body {}', `x.${ext}`)).toEqual([])
})

it.each([':deep', '::v-deep'])('skips only the contents of %s', (pseudo) => {
  expect(lint(`.product-card${pseudo}(.box > div) {}`)).toEqual([])
  expect(lint(`.box${pseudo}(.row span) {}`).map(m => m.messageId)).toEqual(['prefix'])
})

it('reports a scoped :global and only checks class names outside its arguments', () => {
  expect(lint(':global(.box > div) {}')).toEqual([])
  expect(lint('.product-card:global(.box > div) {}').map(m => m.messageId)).toEqual(['scopedGlobal'])
  expect(lint('.box:global(.row span) {}').map(m => m.messageId)).toEqual(['prefix', 'scopedGlobal'])
})

it.each([
  ':deep(.z-popup) .z-popup__body',
  ':deep(.z-popup) > .z-popup__body',
  ':deep() .bar span',
  ':deep .bar span',
  '::v-deep(.box) :is(.bar, span)',
  '::v-deep() .bar span',
  '::v-deep .bar span',
  '.product-card >>> .bar span',
  '.product-card /deep/ .bar span',
])('skips the rest of the selector after a deep boundary in %s', (selector) => {
  expect(lint(`${selector} {}`)).toEqual([])
})

it('keeps checking siblings of :global and independent selectors after :deep', () => {
  for (const selector of [':global(.box) .row > span', ':deep(.box) .bar, .row > span'])
    expect(lint(`${selector} {}`).map(m => m.messageId)).toEqual(['chain', 'prefix', 'bare'])
})

it.each([
  '.model-popup :deep(.z-popup) .z-popup__body {}',
  '.model-popup > :deep(.z-popup) .z-popup__body {}',
  '.model-popup { :deep(.z-popup) .z-popup__body {} }',
  '.model-popup { &.is-disabled { :deep(.icon) {} } }',
  '.model-popup { &.is-disabled { & > ::v-deep(.icon) {} } }',
])('allows a single local container before a deep boundary in %s', (code) => {
  expect(lint(code)).toEqual([])
})

it('checks local chains and state weight before a boundary', () => {
  expect(lint('.product-card .card-title > :deep(.icon) {}').map(m => m.messageId)).toEqual(['chain'])
  expect(lint('.product-card { :deep(.box), .card-title {} }').map(m => m.messageId)).toEqual(['chain'])
  expect(lint('.product-card { &:hover { &.is-open:deep(.icon) {} } }')).toEqual([])
  expect(lint('.product-card { &:hover { &.is-open:focus:deep(.icon) {} } }').map(m => m.messageId)).toEqual(['specificity'])
  expect(lint('.product-card:has(.card-body .card-title) {}')).toEqual([])
})

it.each([
  ':deep(.z-card) { &__header {} }',
  ':deep(.foo) { .bar { &--disabled {} } }',
  '::v-deep(.foo) { @media print { &-item {} } }',
  '.product-card { :deep(.z-popup) { &__body {} } }',
  '.product-card >>> .z-popup { &__body {} }',
  '.product-card /deep/ .z-popup { &__body {} }',
  '.product-card { :deep(.z-popup) &__body {} }',
])('leaves external BEM suffixes untouched in %s', (code) => {
  expect(fix(code)).toEqual({ fixed: false, messages: [], output: code })
})

it('preserves local BEM, class and tag checks in a mixed parent list', () => {
  const code = ':deep(.vendor), .product-card { &__header {} &:hover { .label {} span {} } }'
  expect(lint(code).map(m => m.messageId)).toEqual(['concat', 'prefix', 'bare'])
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

it.each([0, 1, 2])('accepts deprecated maxDepth %i without limiting states or allowing static nesting', (maxDepth) => {
  const code = '.product-card { &:hover { @media print { &::before {} } } }'
  const rules: Linter.RulesRecord = { 'jacob-style/style-flat-selector': ['error', { maxDepth }] }
  expect(lint(code, 'x.scss', rules)).toEqual([])
  expect(lint('.product-card { .product-title {} }', 'x.scss', rules).map(m => m.messageId)).toEqual(['chain'])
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

type Edit = [number, number, string]

function formatter(input: string, edits: Edit[]): Rule.RuleModule {
  return {
    meta: { fixable: 'code', schema: [] },
    create(context) {
      return {
        Program() {
          if (context.sourceCode.text !== input)
            return
          for (const [start, end, value] of edits) {
            context.report({
              loc: context.sourceCode.getLocFromIndex(start),
              message: 'Format SCSS',
              fix: fixer => fixer.replaceTextRange([start, end], value),
            })
          }
        },
      }
    },
  }
}

const card = '.product-card { &-title { color: red; } }'
const title = '.product-card-title { color: red; }'
const other = '.other { color: blue; }\n'
// Keep the last brace as the child's close, then restore the parent in a separate edit.
const inner: Edit[] = [[15, 16, '\n  '], [25, 26, '\n    '], [37, 40, '\n  ']]

it.each<[string, string, Edit[], string]>([
  ['replace newline', `${card}\n`, [...inner, [41, 42, '\n}\n']], `${title}\n`],
  ['insert after newline', `${card}\n`, [...inner, [42, 42, '}\n']], `${title}\n`],
  ['trailing spaces', `${card}  \n`, [...inner, [44, 44, '}\n']], `${title}  \n`],
  ['no newline', card, [...inner, [41, 41, '\n}\n']], title],
  ['following rule', `${card}\n${other}`, [...inner, [42, 42, '}\n']], `${title}\n${other}`],
  ['indentation', `  ${card}\n`, [[17, 18, '\n    '], [27, 28, '\n      '], [39, 42, '\n    '], [44, 44, '  }\n']], `  ${title}\n`],
  ['multiline', '.product-card {\n  &-title { color: red; } }\n', [[27, 28, '\n    '], [39, 42, '\n  '], [44, 44, '}\n']], `${title}\n`],
  ['siblings', '.product-card { &-title {} &-icon {} }\n', [[15, 16, '\n  '], [26, 27, '\n  '], [35, 37, ''], [39, 39, '}\n']], '.product-card-title {} .product-card-icon {}\n'],
])('isolates BEM expansion from format/prettier edits (%s)', (_, input, edits, expected) => {
  const filename = 'a.scss'
  const format: Linter.Config = {
    files: ['**/*.scss'],
    plugins: { format: { rules: { prettier: formatter(input, edits) } } },
    rules: { 'format/prettier': 'error' },
  }
  const base = config(filename, { 'jacob-style/style-require-prefixed-class': 'off' })
  const formatted = new Linter().verifyAndFix(input, [{ files: format.files, languageOptions: { parser: plainParser } }, format], { filename })
  expect(formatted.fixed).toBe(true)
  expect(scss.parse(formatted.output).toString().replace(/\s/g, '')).toBe(input.replace(/\s/g, ''))

  const result = new Linter().verifyAndFix(input, [...base, format], { filename, fix: true })
  expect(() => scss.parse(result.output)).not.toThrow()
  expect(result).toEqual({ fixed: true, messages: [], output: expected })
  expect(fix(input).output).toBe(expected)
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
