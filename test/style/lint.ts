import { Linter } from 'eslint'
import * as vueParser from 'vue-eslint-parser'
import { createStyleConfigs } from '../../src/style'

export function config(filename: string, rules?: Linter.RulesRecord) {
  const [base] = createStyleConfigs({ rules })
  return filename.endsWith('.vue')
    ? [{ ...base, files: ['**/*.vue'], languageOptions: { parser: vueParser } }]
    : [base]
}

export function lint(code: string, filename = 'a.scss', rules?: Linter.RulesRecord) {
  return new Linter().verify(code, config(filename, rules), { filename })
}
