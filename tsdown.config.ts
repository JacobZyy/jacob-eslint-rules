import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: ['src/index.ts', 'src/vue.ts', 'src/style.ts'],
  dts: true,
  clean: true,
  format: ['esm'],
  fixedExtension: true,
})
