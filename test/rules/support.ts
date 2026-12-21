import * as tsParser from '@typescript-eslint/parser'
import { Linter } from 'eslint'
import { expect } from 'vitest'
import { rules as pluginRules } from '../../src'

export function lintRules(code: string, filename: string, rules: Linter.Config['rules']) {
  const linter = new Linter()
  const messages = linter.verify(code, [
    {
      files: [filename],
      languageOptions: { parser: tsParser },
      plugins: {
        jacob: { rules: pluginRules },
      },
      rules,
    },
  ], { filename })
  expect(messages).not.toContainEqual(expect.objectContaining({ fatal: true }))
  return messages
}

export function ruleIds(code: string) {
  const enabled = Object.fromEntries(Object.keys(pluginRules).map(name => [`jacob/${name}`, 'error' as const]))
  return lintRules(code, 'example.ts', enabled).map(message => message.ruleId)
}

export function fix(code: string, name: keyof typeof pluginRules) {
  return new Linter().verifyAndFix(code, {
    files: ['*.ts'],
    languageOptions: { parser: tsParser },
    plugins: { jacob: { rules: pluginRules } },
    rules: { [`jacob/${name}`]: 'error' },
  }, { filename: 'example.ts' })
}
