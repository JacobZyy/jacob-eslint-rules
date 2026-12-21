import { describe, expect, it } from 'vitest'
import { ruleIds } from './support'

describe('custom rules', () => {
  it.each([
    ['jacob/no-let-default-overwrite', 'let description = "fallback"\nif (error instanceof Error) description = error.message'],
    ['jacob/no-let-default-overwrite', 'let items: string[] = []\nif (ready) { items = fetchItems() }'],
    ['jacob/no-redundant-field-mirror', 'const detail = store.detail\nconst recycleOrderId = detail?.recycleOrderId\nconst baseInfo = detail?.baseInfo'],
    ['jacob/no-redundant-field-mirror', 'const user = fetchUser()\nconst id = user.profile.id\nconst title = user.profile.title'],
    ['jacob/no-catch-silent-fallback', 'try { parse() } catch { return [] }'],
    ['jacob/no-catch-silent-fallback', 'try { parse() } catch (e) { return null }'],
    ['jacob/no-catch-silent-fallback', 'try { parse() } catch (e) { return "" as string }'],
    ['jacob/no-catch-silent-fallback', 'try { parse() } catch (e) { return }'],
    ['jacob/no-catch-silent-fallback', 'function fallback() { try { return load() } catch { return false } }'],
    ['jacob/no-catch-silent-fallback', 'async function submit() { try { await api.save() } catch { return false } }'],
    ['jacob/ai-comment-budget', `// ${Array.from({ length: 55 }).fill('word').join(' ')}`],
    ['jacob/ai-comment-budget', `// ${'中'.repeat(185)}`],
    [
      'jacob/ai-comment-budget',
      Array.from({ length: 7 }, (_, i) => `// line ${i + 1}`).join('\n'),
    ],
    ['jacob/ai-comment-budget', '// const legacyValue = fetchLegacy()'],
    ['jacob/ai-comment-budget', '// if (flag) {\n// console.log(flag)\n// }'],
    ['jacob/ai-comment-budget', '// <Button onClick={save} />'],
  ])('triggers %s', (expectedRuleId, code) => {
    expect(ruleIds(code)).toContain(expectedRuleId)
  })

  it.each([
    ['jacob/no-let-default-overwrite', 'let total = 0\nif (hasTax) total += tax'],
    ['jacob/no-let-default-overwrite', 'let count = 1\nif (extra) count = count + 1'],
    ['jacob/no-let-default-overwrite', 'let result = createDefault()\nif (override) result = override'],
    ['jacob/no-let-default-overwrite', 'let label = "a"\nif (flag) label = "b"\nelse label = "c"'],
    ['jacob/no-redundant-field-mirror', 'const user = fetchUser()\nconst role = user.role'],
    ['jacob/no-redundant-field-mirror', 'const detail = store.detail\nconst id = detail.id\nconst label = formatLabel(detail.name)'],
    ['jacob/no-redundant-field-mirror', 'const { baseInfo, recycleOrderId } = store.detail ?? {}'],
    ['jacob/no-catch-silent-fallback', 'try { parse() } catch (e) { console.error(e); return [] }'],
    ['jacob/no-catch-silent-fallback', 'try { parse() } catch (e) { throw new Error("bad", { cause: e }) }'],
    ['jacob/no-catch-silent-fallback', 'try { parse() } catch (e) { return recoverFromError(e) }'],
    ['jacob/no-catch-silent-fallback', 'function isValidJson(text: string) { try { JSON.parse(text); return true } catch { return false } }'],
    ['jacob/no-catch-silent-fallback', 'function isValidJson(text: string) { try { JSON.parse(text) } catch { return false }\nreturn true }'],
    ['jacob/no-catch-silent-fallback', 'function isHttpsUrl(input: string) { let url: URL\ntry { url = new URL(input) } catch { return false }\nreturn url.protocol === "https:" }'],
    ['jacob/no-catch-silent-fallback', 'function canParseUrl(input: string) { try { return new URL(input).protocol === "https:" } catch { return false } }'],
    ['jacob/no-catch-silent-fallback', 'function parseStatus() { try { return parse() } catch { return "INVALID" } }'],
    ['jacob/no-catch-silent-fallback', 'function findIdx() { try { return locate() } catch { return -1 } }'],
    ['jacob/ai-comment-budget', `/**\n * ${Array.from({ length: 65 }).fill('doc').join(' ')}\n * @example\n * const demo = true\n */`],
    ['jacob/ai-comment-budget', '// eslint-disable-next-line no-console'],
    ['jacob/ai-comment-budget', '// 示例：`const a = 1; return a` 仅作说明'],
    ['jacob/ai-comment-budget', 'const first = 1 // alpha\nconst second = 2 // beta\nconst third = 3 // gamma'],
  ])('does not false-positive %s', (ruleId, code) => {
    expect(ruleIds(code)).not.toContain(ruleId)
  })
})
