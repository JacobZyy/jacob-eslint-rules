import type { Linter } from 'eslint'
import { expect, it } from 'vitest'
import { lint } from './lint'

const important = 'jacob-style/style-no-important'

it.each(['css', 'scss', 'less'])('reports each important declaration once in %s', (ext) => {
  const code = `.product-card, .submit-btn {
  color: red!important;
  padding: 0 ! IMPORTANT;
  content: "!important";
  /* margin: 0 !important; */
  @media print { display: none !Important; }
}`
  expect(lint(code, `file.${ext}`).map(m => [m.line, m.ruleId, m.messageId])).toEqual([
    [2, important, 'important'],
    [3, important, 'important'],
    [6, important, 'important'],
  ])
})

it.each([
  ':deep(.vendor) .box span',
  '.product-card:deep(.button)',
  '.product-card > :deep(.button)',
  '.product-card ::v-deep(.button)',
  '.product-card ::v-deep .button',
  '.product-card >>> .button',
  '.product-card /deep/ .button',
  ':global(.button)',
])('exempts direct and nested declarations targeted by %s', (selector) => {
  const code = `@media screen { ${selector} {
    padding: 0 !important;
    .child { @supports (display: grid) { display: grid !important; } }
  } }`
  expect(lint(code)).toEqual([])
})

it.each(['keyframes', '-webkit-keyframes', '-moz-keyframes'])('skips declarations and selectors in @%s', (name) => {
  expect(lint(`@media screen { @${name} spin {
    from { opacity: 0 !important; }
    50%, to { opacity: 1 !important; }
  } }`)).toEqual([])
})

it('checks local declarations without a selector in a mixin', () => {
  expect(lint('@mixin label { color: red !important; }').map(m => m.messageId)).toEqual(['important'])
})

it('checks only local declarations when branches and nested rules mix scopes', () => {
  const code = `.product-card {
    color: red !important;
    &.is-open { :deep(.vendor) { color: blue !important; } }
    &:hover { @media print { color: pink !important; } }
    > ::v-deep(.input) { height: auto !important; }
    :slotted(.slot-label) { color: black !important; }
  }
  :deep(.vendor), .card-title { padding: 0 !important; }
  :global(.vendor), .product-card { &:hover { color: blue !important; } }
  :global(.vendor) .card-title { padding: 1px !important; }`
  expect(lint(code).map(m => [m.line, m.messageId])).toEqual([
    [2, 'important'],
    [4, 'important'],
    [6, 'important'],
    [8, 'important'],
    [9, 'important'],
    [10, 'important'],
  ])
})

it('does not treat a local container around :global as a top-level exemption', () => {
  const code = '.product-card { :global(.vendor) { color: red !important; } }'
  expect(lint(code).map(m => m.messageId)).toEqual(['scopedGlobal', 'important'])
})

it('ignores matching local classes per expanded branch, including parent states', () => {
  const rules: Linter.RulesRecord = { [important]: ['error', { ignorePatterns: ['^zz-', '^is-legacy$'] }] }
  const code = `.zz-input { color: red !important; &:focus { padding: 0 !important; } }
  .product-card { &.is-legacy { .card-title { color: red !important; } } }
  .zz-input, :deep(.vendor) { color: red !important; }
  .zz-input, .submit-btn { color: red !important; }
  .product-card { @media screen { color: blue !important; } }
  :slotted(.zz-label) { padding: 0 !important; }`
  expect(lint(code, 'file.scss', rules).map(m => [m.line, m.messageId])).toEqual([[4, 'important'], [5, 'important']])
})

it('locates selector and declaration diagnostics in multiple Vue style blocks', () => {
  const code = [
    '<template><div>🌿</div></template>',
    '<style scoped>.product-card .card-title {}</style>',
    '<style lang="scss" scoped>',
    '  .product-card { &.is-active { .card-title::before {} } }',
    '  .product-card { :deep(.vendor) { color: red !important; } }',
    '  #root .card-title {}',
    '</style>',
    '<style lang="less">',
    '  .submit-btn {',
    '    color: red !important;',
    '  }',
    '</style>',
  ].join('\r\n')
  expect(lint(code, 'Card.vue').map(m => [m.line, m.column, m.messageId])).toEqual([
    [2, 15, 'chain'],
    [6, 3, 'id'],
    [10, 5, 'important'],
  ])
})
