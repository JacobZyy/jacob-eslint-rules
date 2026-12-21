import { describe, expect, it } from 'vitest'
import { ruleIds } from './support'

describe('function rules', () => {
  it.each([
    ['jacob/no-explicit-void-return', 'function run(): void { effect() }'],
    ['jacob/no-explicit-void-return', 'const run = (): void => { effect() }'],
    ['jacob/no-explicit-void-return', 'export class Service { private helper(): void { effect() } }'],
    ['jacob/no-explicit-void-return', 'export class Service { #helper(): void { effect() } }'],
    ['jacob/no-explicit-void-return', 'export function outer(): void { function inner(): void { effect() } }'],
    ['jacob/no-passthrough-wrapper', 'function clearPaymentRecipient() { return store.clearPaymentRecipient() }'],
    ['jacob/no-passthrough-wrapper', 'function forward(value: string) { return realTarget(value) }\nforward("x")'],
    ['jacob/no-passthrough-wrapper', 'const forward = (value: string) => realTarget(value)\nforward("x")'],
    ['jacob/no-passthrough-wrapper', 'const forward = (...args: unknown[]) => realTarget(...args)\nemitter.on("x", forward)'],
    ['jacob/no-passthrough-wrapper', 'const handler = () => store.save()\nhandler()'],
    ['jacob/no-passthrough-wrapper', 'const forward = (a: string, ...rest: number[]) => realTarget(a, ...rest)'],
    ['jacob/no-passthrough-wrapper', 'const getId = (item: Item) => item?.id'],
  ])('triggers %s', (expectedRuleId, code) => {
    expect(ruleIds(code)).toContain(expectedRuleId)
  })

  it.each([
    ['jacob/no-explicit-void-return', 'type Callback = () => void'],
    ['jacob/no-explicit-void-return', 'interface Port { run(): void }'],
    ['jacob/no-explicit-void-return', 'declare function run(): void'],
    ['jacob/no-explicit-void-return', 'export function run(): void { effect() }'],
    ['jacob/no-explicit-void-return', 'export default function run(): void { effect() }'],
    ['jacob/no-explicit-void-return', 'export default (): void => { effect() }'],
    ['jacob/no-explicit-void-return', 'export const run = (): void => { effect() }'],
    ['jacob/no-explicit-void-return', 'export class Service { run(): void { effect() } }'],
    ['jacob/no-explicit-void-return', 'export default class { run(): void { effect() } }'],
    ['jacob/no-explicit-void-return', 'function save(): void { effect() }\nexport { save }'],
    ['jacob/no-explicit-void-return', 'const save = (): void => { effect() }\nexport { save as doSave }'],
    ['jacob/no-explicit-void-return', 'function save(): void { effect() }\nexport default save'],
    ['jacob/no-explicit-void-return', 'const save = (): void => { effect() }\nexport default save'],
    ['jacob/no-explicit-void-return', 'class Service { run(): void { effect() } }\nexport { Service }'],
    ['jacob/no-explicit-void-return', 'class Service { run(): void { effect() } }\nexport default Service'],
    ['jacob/no-explicit-void-return', 'const Service = class { run(): void { effect() } }\nexport { Service }'],
    ['jacob/no-passthrough-wrapper', 'export function clearPaymentRecipient() { return store.clearPaymentRecipient() }'],
    ['jacob/no-passthrough-wrapper', 'export const getId = (item: Item) => item.id'],
    ['jacob/no-passthrough-wrapper', 'function getId(item: Item) { return item.id }\nexport { getId }'],
    ['jacob/no-passthrough-wrapper', 'const format = ({ name }: User) => formatName(name)'],
    ['jacob/no-passthrough-wrapper', 'const submit = () => save(currentId)'],
    ['jacob/no-passthrough-wrapper', 'const labels = items.map(item => item.label)'],
    ['jacob/no-passthrough-wrapper', 'const handler: ClickHandler = () => store.clear()'],
    ['jacob/no-passthrough-wrapper', 'const handler = () => store.save()\ntarget.addEventListener("save", handler)\ntarget.removeEventListener("save", handler)'],
    ['jacob/no-passthrough-wrapper', 'const wrap = (id: string) => { store.save(id) }'],
    ['jacob/no-passthrough-wrapper', 'const trimArg = (val: string) => handle(val)\nlist.forEach(trimArg)'],
    ['jacob/no-passthrough-wrapper', 'const fetchTyped = (url: string) => client.get<User>(url)'],
    ['jacob/no-passthrough-wrapper', 'const helper = async (id: string) => load(id)'],
  ])('does not false-positive %s for %s', (ruleId, code) => {
    expect(ruleIds(code)).not.toContain(ruleId)
  })
})
