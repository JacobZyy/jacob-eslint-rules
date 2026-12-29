import type { Linter } from 'eslint'
import { name, version } from '../package.json'
import { plainParser } from './style/parser'
import { ruleStyleFlatSelector } from './style/rules/style-flat-selector'
import { ruleStyleNoBareTagSelector } from './style/rules/style-no-bare-tag-selector'
import { ruleStyleNoImportant } from './style/rules/style-no-important'
import { ruleStyleNoScssBemConcat } from './style/rules/style-no-scss-bem-concat'
import { ruleStyleRequirePrefixedClass } from './style/rules/style-require-prefixed-class'
import { ruleStyleSelectorBudget } from './style/rules/style-selector-budget'

export { getParsedStyleBlocks } from './style/parser'
export {
  plainParser,
  ruleStyleFlatSelector,
  ruleStyleNoBareTagSelector,
  ruleStyleNoImportant,
  ruleStyleNoScssBemConcat,
  ruleStyleRequirePrefixedClass,
  ruleStyleSelectorBudget,
}

export const styleRules = {
  'style-no-scss-bem-concat': ruleStyleNoScssBemConcat,
  'style-flat-selector': ruleStyleFlatSelector,
  'style-require-prefixed-class': ruleStyleRequirePrefixedClass,
  'style-no-bare-tag-selector': ruleStyleNoBareTagSelector,
  'style-selector-budget': ruleStyleSelectorBudget,
  'style-no-important': ruleStyleNoImportant,
}

export const stylePlugin = { meta: { name: `${name}/style`, version }, rules: styleRules }

export function createStyleConfigs(options: { files?: string[], rules?: Linter.RulesRecord } = {}): Linter.Config[] {
  return [{
    files: options.files ?? ['**/*.{c,le,sc}ss'],
    languageOptions: { parser: plainParser },
    plugins: { 'jacob-style': stylePlugin },
    rules: {
      ...Object.fromEntries(Object.keys(styleRules).map(key => [`jacob-style/${key}`, 'error' as const])),
      ...options.rules,
    },
  }]
}
