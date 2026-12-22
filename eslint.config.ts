import antfu from '@antfu/eslint-config'

export default antfu({
  type: 'lib',
  ignores: ['.release-please-manifest.json', 'CHANGELOG.md'],
  rules: { 'ts/explicit-function-return-type': 'off' },
})
