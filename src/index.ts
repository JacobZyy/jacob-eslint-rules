import type { Linter } from 'eslint'
import { name, version } from '../package.json'
import { ruleAICommentBudget } from './rules/ai-comment-budget'
import { ruleIfNewlineCurly } from './rules/if-newline-curly'
import { ruleNoCatchSilentFallback } from './rules/no-catch-silent-fallback'
import { ruleNoDoubleTypeAssertion } from './rules/no-double-type-assertion'
import { ruleNoEmptyArrayFallbackChain } from './rules/no-empty-array-fallback-chain'
import { ruleNoExplicitVoidReturn } from './rules/no-explicit-void-return'
import { ruleNoLetDefaultOverwrite } from './rules/no-let-default-overwrite'
import { ruleNoMultilineTernaryBranch } from './rules/no-multiline-ternary-branch'
import { ruleNoPassthroughWrapper } from './rules/no-passthrough-wrapper'
import { ruleNoRedundantFalsyFallback } from './rules/no-redundant-falsy-fallback'
import { ruleNoRedundantFieldMirror } from './rules/no-redundant-field-mirror'
import { ruleNoStringConstructor } from './rules/no-string-constructor'
import { ruleNoTernaryUndefinedBranch } from './rules/no-ternary-undefined-branch'
import { ruleTestFileBudget } from './rules/test-file-budget'
import { ruleTestNoUncleanedTimers } from './rules/test-no-uncleaned-timers'

export const rules = {
  'no-string-constructor': ruleNoStringConstructor,
  'no-double-type-assertion': ruleNoDoubleTypeAssertion,
  'no-empty-array-fallback-chain': ruleNoEmptyArrayFallbackChain,
  'no-ternary-undefined-branch': ruleNoTernaryUndefinedBranch,
  'no-redundant-falsy-fallback': ruleNoRedundantFalsyFallback,
  'ai-comment-budget': ruleAICommentBudget,
  'if-newline-curly': ruleIfNewlineCurly,
  'no-catch-silent-fallback': ruleNoCatchSilentFallback,
  'no-explicit-void-return': ruleNoExplicitVoidReturn,
  'no-let-default-overwrite': ruleNoLetDefaultOverwrite,
  'no-multiline-ternary-branch': ruleNoMultilineTernaryBranch,
  'no-passthrough-wrapper': ruleNoPassthroughWrapper,
  'no-redundant-field-mirror': ruleNoRedundantFieldMirror,
  'test-file-budget': ruleTestFileBudget,
  'test-no-uncleaned-timers': ruleTestNoUncleanedTimers,
}

export {
  ruleAICommentBudget,
  ruleIfNewlineCurly,
  ruleNoCatchSilentFallback,
  ruleNoDoubleTypeAssertion,
  ruleNoEmptyArrayFallbackChain,
  ruleNoExplicitVoidReturn,
  ruleNoLetDefaultOverwrite,
  ruleNoMultilineTernaryBranch,
  ruleNoPassthroughWrapper,
  ruleNoRedundantFalsyFallback,
  ruleNoRedundantFieldMirror,
  ruleNoStringConstructor,
  ruleNoTernaryUndefinedBranch,
  ruleTestFileBudget,
  ruleTestNoUncleanedTimers,
}

type Domain = 'style' | 'ts' | 'test' | 'aiHook' | 'recommended'
type RuleName = keyof typeof rules
const style: RuleName[] = ['if-newline-curly']
const ts: RuleName[] = [
  'no-catch-silent-fallback',
  'no-explicit-void-return',
  'no-let-default-overwrite',
  'no-multiline-ternary-branch',
  'no-passthrough-wrapper',
  'no-redundant-field-mirror',
]
const aiHook: RuleName[] = [
  ...ts,
  'ai-comment-budget',
  'no-string-constructor',
  'no-double-type-assertion',
  'no-empty-array-fallback-chain',
  'no-ternary-undefined-branch',
  'no-redundant-falsy-fallback',
]

export const configs = {} as Record<Domain, Linter.Config>
export const plugin: { meta: { name: string, version: string }, rules: typeof rules, configs: typeof configs } = { meta: { name, version }, rules, configs }

function preset(domain: Domain, names: RuleName[], severity: 'warn' | 'error'): Linter.Config {
  return {
    name: `jacob/${domain}`,
    plugins: { jacob: plugin },
    rules: Object.fromEntries(names.map(id => [`jacob/${id}`, severity])),
  }
}

configs.style = preset('style', style, 'error')
configs.ts = preset('ts', ts, 'warn')
configs.test = {
  ...preset('test', ['test-file-budget', 'test-no-uncleaned-timers'], 'warn'),
  files: ['**/*.{test,spec}.?([cm])[jt]s?(x)', '**/__tests__/**'],
}
configs.aiHook = preset('aiHook', aiHook, 'error')
configs.recommended = {
  name: 'jacob/recommended',
  plugins: { jacob: plugin },
  rules: { ...configs.style.rules, ...configs.ts.rules },
}

export default plugin
