import * as tsParser from '@typescript-eslint/parser'
import { Linter } from 'eslint'
import vue from 'eslint-plugin-vue'
import { expect, it } from 'vitest'
import * as vueParser from 'vue-eslint-parser'
import { extendVueMacroOrder, VUE_MACROS_ORDER } from '../../src/vue'

function fixVue(script: string) {
  const rule = extendVueMacroOrder(vue.rules['define-macros-order'])
  return new Linter().verifyAndFix(`<script setup lang="ts">\n${script}\n</script>`, {
    files: ['*.vue'],
    languageOptions: { parser: vueParser, parserOptions: { parser: tsParser } },
    plugins: { vue: { rules: { 'define-macros-order': rule } } },
    rules: { 'vue/define-macros-order': VUE_MACROS_ORDER },
  }, { filename: 'Example.vue' })
}

it('moves dependent types and lets Vue sort macros on the next pass', () => {
  const types = 'type Base = { id: string }\ninterface Props extends Base {}'
  const result = fixVue(`defineEmits(["save"])\ndefineProps<Props>()\n${types}`)
  expect(result.messages).toEqual([])
  expect(result.output).toContain(`${types}\ndefineProps<Props>()\ndefineEmits(["save"])`)
})

it('leaves ordered declarations alone', () => {
  expect(fixVue('type Props = { id: string }\ndefineProps<Props>()')).toMatchObject({ fixed: false, messages: [] })
})

it('keeps declarations after runtime dependencies', () => {
  expect(fixVue('const value = 1\ntype Props = { id: typeof value }\ndefineProps<Props>()')).toMatchObject({
    fixed: false,
    messages: [{ messageId: 'typesBeforeMacros' }],
  })
})

it('does not join a following expression to the macro', () => {
  expect(fixVue('defineProps<Props>()\ninterface Props {}\n(run)()')).toMatchObject({
    fixed: false,
    messages: [{ messageId: 'typesBeforeMacros' }],
  })
})
