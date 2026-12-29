# @jacob-z/jacob-eslint-rules

适用于 ESLint 9+ Flat Config 的 ESM 插件。主入口提供 15 条规则，Vue 子入口提供 1 条依赖上游规则的扩展。规则只读取语法树和作用域，无需 TypeScript 类型服务。

## 安装和使用

```sh
pnpm add -D eslint @jacob-z/jacob-eslint-rules
```

在 `eslint.config.mjs` 中引入配置块。TypeScript 项目还需在项目配置中为对应文件指定解析器，例如 `@typescript-eslint/parser`。

```js
import jacob from '@jacob-z/jacob-eslint-rules'

export default [
  jacob.configs.recommended,
  jacob.configs.test,
  // 严格检查时在末尾加入 jacob.configs.aiHook
]
```

每个块都注册 `jacob` 命名空间。`recommended` 组合 `style`（error）与 `ts`（warn）。`test` 仅在 test、spec 后缀和 __tests__ 目录下启用两条警告。`aiHook` 将 TS & Clear Code 和 AI-Hook 两组规则设为 error。

默认导出与具名导出 `plugin` 相同。也可以直接导入 `configs`、`rules` 或单条规则（如 `ruleNoStringConstructor`）。以下示例把主入口规则挂到自定义命名空间。

```js
import { rules } from '@jacob-z/jacob-eslint-rules'

export default [{
  plugins: { nlab: { rules } },
  rules: {
    'nlab/no-string-constructor': 'warn',
    'nlab/no-empty-array-fallback-chain': ['error', { methods: ['map', 'filter'] }],
    'nlab/no-redundant-falsy-fallback': ['error', { filterFunctions: ['joinText', 'compact'] }],
  },
}]
```

两个列表均替换默认值。`methods` 默认检查 map、filter、forEach、some、every、find、findIndex、flatMap、reduce、slice、includes、join。`filterFunctions` 默认只含 joinText，传空数组可仅检查 `.filter(Boolean)`。

## Vue 子入口

安装 `eslint-plugin-vue`、`vue-eslint-parser` 和 `@typescript-eslint/parser`。以下配置使用单独的命名空间，项目中若已启用原版 `vue/define-macros-order`，请关闭原版以避免重复报告。

```js
import { extendVueMacroOrder, VUE_MACROS_ORDER } from '@jacob-z/jacob-eslint-rules/vue'
import * as tsParser from '@typescript-eslint/parser'
import vue from 'eslint-plugin-vue'
import * as vueParser from 'vue-eslint-parser'

export default [{
  files: ['**/*.vue'],
  languageOptions: { parser: vueParser, parserOptions: { parser: tsParser } },
  plugins: {
    local: { rules: { 'define-macros-order': extendVueMacroOrder(vue.rules['define-macros-order']) } },
  },
  rules: { 'local/define-macros-order': VUE_MACROS_ORDER },
}]
```

## 规则清单

fixable 表示可通过 `eslint --fix` 修复安全场景。suggestions 需手动确认。采用字符串转换建议前请确认空值语义，例如 `String(null)` 返回文本，而可选链返回 undefined。移除假值兜底后请检查 TypeScript 对过滤结果的类型推断。

| 分组 | 规则 | 检查内容 | fixable | suggestions |
| --- | --- | --- | --- | --- |
| Style | if-newline-curly | 单行 if 改用多行花括号 | 是 | 否 |
| Vue | define-macros-order | 排序编译宏并前置 props 和 emits 依赖的类型 | 随上游 | 否 |
| TS & Clear Code | no-explicit-void-return | 移除非导出函数可推断的 void 返回类型 | 是 | 否 |
| TS & Clear Code | no-catch-silent-fallback | 避免捕获异常后静默返回空值 | 否 | 否 |
| TS & Clear Code | no-let-default-overwrite | 避免 let 初始化后立即按条件覆写 | 否 | 否 |
| TS & Clear Code | no-multiline-ternary-branch | 避免跨行三元分支 | 否 | 否 |
| TS & Clear Code | no-passthrough-wrapper | 避免仅透传参数或读取属性的包装函数 | 否 | 否 |
| TS & Clear Code | no-redundant-field-mirror | 避免连续把本地对象字段复制到变量 | 否 | 否 |
| Test | test-file-budget | 限制测试文件行数和用例数 | 否 | 否 |
| Test | test-no-uncleaned-timers | 检查 Vitest 模拟计时器清理 | 否 | 否 |
| AI-Hook | ai-comment-budget | 限制冗长注释与注释掉的代码 | 否 | 否 |
| AI-Hook | no-string-constructor | 检查带参数的 String 调用 | 否 | 是 |
| AI-Hook | no-empty-array-fallback-chain | 避免数组方法调用前兜底空数组 | 否 | 否 |
| AI-Hook | no-ternary-undefined-branch | 检查判空三元与普通三元的 undefined 分支，普通条件豁免对象属性、数组元素及类型收窄 | 否 | 否 |
| AI-Hook | no-double-type-assertion | 禁止经 unknown 或 any 双重断言 | 否 | 否 |
| AI-Hook | no-redundant-falsy-fallback | 移除过滤假值前数组元素的冗余兜底 | 否 | 是 |

## `@jacob-z/jacob-eslint-rules/style`

样式子入口独立加载 PostCSS。主入口和 Vue 入口无需引入样式规则。`createStyleConfigs()` 默认对 CSS、Less 和 SCSS 启用六条规则，级别均为 `error`。检查 Vue 单文件组件时，请安装 `vue-eslint-parser`，并保留项目现有的 Vue 脚本解析配置。

```js
import { createStyleConfigs } from '@jacob-z/jacob-eslint-rules/style'
import * as vueParser from 'vue-eslint-parser'

const ignorePatterns = ['^vendor-']
const [styles] = createStyleConfigs({
  rules: {
    'jacob-style/style-selector-budget': ['error', {
      maxSegments: 2,
      maxSpecificity: [0, 3, 0],
      ignorePatterns,
    }],
    'jacob-style/style-flat-selector': ['error', { ignorePatterns }],
    'jacob-style/style-no-important': ['error', { ignorePatterns }],
    'jacob-style/style-require-prefixed-class': ['error', {
      ignoreClasses: ['legacy'],
      ignorePatterns,
    }],
    'jacob-style/style-no-bare-tag-selector': ['error', { ignoreTags: ['html', 'body'] }],
  },
})

export default [
  styles,
  {
    files: ['**/*.vue'],
    languageOptions: { parser: vueParser },
    plugins: styles.plugins,
    rules: styles.rules,
  },
]
```

`createStyleConfigs({ files, rules })` 返回配置数组。`files` 默认是 `['**/*.{c,le,sc}ss']`，`rules` 可覆盖单条规则的级别和选项。独立样式文件使用 `plainParser`。Vue 配置只复用插件和规则，可以检查同一文件中的多个 CSS、PCSS、SCSS 或 Less 内联 `<style>` 块。子入口也导出 `stylePlugin`、`styleRules`、`getParsedStyleBlocks`、`plainParser` 和下列单条规则。

| 规则与具名导出 | 检查范围和配置 |
| --- | --- |
| `style-selector-budget` · `ruleStyleSelectorBudget` | 限制展开后的本地段数和权重，禁止在本地容器内使用 `:global(...)`。默认 `maxSegments: 2`、`maxSpecificity: [0, 3, 0]`，支持 `ignorePatterns`。 |
| `style-flat-selector` · `ruleStyleFlatSelector` | 仅提示两段之间用空格或 `>` 连接，且父段无状态修饰的静态父子选择器。支持 `ignorePatterns`。旧选项 `maxDepth` 已弃用，仍接受非负整数，不再按源码嵌套层数报错。 |
| `style-no-important` · `ruleStyleNoImportant` | 逐条检查本地声明中的 `!important`，支持 `ignorePatterns`。字符串和注释中的同名文本不触发。 |
| `style-no-scss-bem-concat` · `ruleStyleNoScssBemConcat` | SCSS 中将 `&-title`、`&__title`、`&--active` 写成可直接搜索的完整类名。允许同元素状态和 `&:deep(...)`。无配置项。 |
| `style-require-prefixed-class` · `ruleStyleRequirePrefixedClass` | 使用至少两词的 kebab-case，如 `.product-card`、`.filter-bar-row`。豁免 `.is-*`、`.has-*`。`ignoreClasses`（默认 `[]`）按不带点的类名精确匹配，也支持 `ignorePatterns`。模板工具类及 `@apply` 不参与检查。 |
| `style-no-bare-tag-selector` · `ruleStyleNoBareTagSelector` | 用组件类代替 `div`、`.product-card img`、`ul li` 中的裸标签。`ignoreTags` 替换默认的 `['html', 'body']`。 |

### 如何计算两项预算

先展开嵌套的 `&`、隐式后代和逗号列表，再逐个选择器检查。`@media`、`@supports` 等条件不增加段数。超预算或容器内使用 `:global(...)` 时，由 `style-selector-budget` 报告，`style-flat-selector` 不重复提示同一分支。

- **段数**按后代空格、`>`、`+`、`~` 分隔。`.product-card.is-active .card-title::before` 有两段。`.product-card .card-body .card-title` 有三段，超过默认上限。单层兄弟选择器允许使用。
- **权重**用 `[a, b, c]` 表示。分别比较 ID 数 `a` 和类、属性、伪类的权重 `b`。默认禁止 `#id`，允许最多 3 个单位的类权重。第三项 `c` 记录标签和伪元素，不设上限。`::before`、`::after` 不占类预算，所以 `.product-card.is-active .card-title::before` 的权重 `[0, 3, 1]` 可以通过。
- `:where(...)` 权重为零。`:is(...)`、`:not(...)`、`:has(...)` 各取参数中权重最高的分支，参数内的组合器不增加外层段数。

### 推荐写法

```scss
// 普通子元素直接平铺，不写 .product-card .card-title 或 .product-card > .card-title
.card-title { font-weight: 600; }

.product-card {
  &:hover { background: #eee; }
  &[disabled] { cursor: default; }
  &::before { content: ''; }

  // 父状态控制子元素，等价于 .product-card.is-disabled .card-title
  &.is-disabled {
    .card-title { opacity: 0.5; }
  }
}

// 覆写子组件根节点用同元素复合类，内部元素用单层穿透，避免 !important
.submit-btn.zz-button { padding: 8px; }
.model-popup > :deep(.z-popup__body) { padding: 0; }
```

### 穿透、豁免和自动修复

- 所有规则跳过 `@keyframes` 及带厂商前缀的关键帧。遇到 `:deep(...)`、`::v-deep`、`>>>`、`/deep/` 时，仍检查左侧本地选择器，跳过穿透目标、右侧选择器及其嵌套块。穿透目标和顶层 `:global(...)` 内的声明豁免 `!important` 检查。请把全局样式放在顶层，`.model-popup :global(.button)` 和 `.model-popup { :global(.button) {} }` 都会报错。
- `:slotted(...)` 只在计算预算和判断静态父子关系时作为边界。其类名、标签和 `!important` 仍参与检查。
- `ignorePatterns` 默认是 `[]`，每条规则单独配置。正则表达式字符串匹配不带点的本地类名。预算、扁平和 `!important` 规则按展开后的分支豁免，命中父类名也有效。逗号列表中仍有未豁免的本地分支时，共用声明仍会检查。类名规则只豁免匹配的类名。
- 仅 SCSS 拼接规则支持 `--fix`。例如 `.product-card { &-title { color: red } }` 可展开为 `.product-card-title { color: red }`。自动提升仅适用于顶层单类父规则末尾的简单规则，遇到选择器列表、插值、指令或后续声明时请手动重构。展开会保留原有的 `__` 和 `--`，如仍有命名提示，请同步修改模板和样式中的类名。
