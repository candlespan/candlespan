import { NAMES } from '../../../src/run/globals.ts';

/**
 * Walks over everything that a program can get hold of: by properties, prototypes and getters, and by calling each function without a
 * `this`. Plots `reached`, `open`, `kept`, `odd`: how many objects can be reached, are not frozen, have a setter that keeps a value, are a
 * clock, chance, a port or text as code. Each bar has the same numbers.
 */
export const reach = `
const { getPrototypeOf, getOwnPropertyDescriptors, getOwnPropertyNames, getOwnPropertySymbols, isFrozen, hasOwn } = Object
const library = require('@candlespan/scripts/sdk')
// Not called: a run ends if they get something else than a number.
const ours = new Set([require, ...Object.values(library)])
const shouldBeGone = /^(Date|now|random|DateTimeFormat|eval|fetch|postMessage|setTimeout|Proxy|WeakRef|FinalizationRegistry|SharedArrayBuffer|Worker|importScripts|MessagePort|close)$/
const isObject = (value) => value !== null && (typeof value === 'object' || typeof value === 'function')

const seen = new Set(), queue = []
const add = (value) => {
  if (!isObject(value) || seen.has(value)) return
  seen.add(value)
  queue.push(value)
}
const partsOf = (object) => {
  const all = getOwnPropertyDescriptors(object)
  return [...getOwnPropertyNames(all), ...getOwnPropertySymbols(all)].map((name) => all[name])
}
// Of an object that is made here only what it shares with others.
const addShared = (value) => {
  if (!isObject(value)) return
  add(getPrototypeOf(value))
  for (const { get, set } of partsOf(value)) {
    add(get)
    add(set)
  }
}
const caught = (run) => {
  try { run() } catch (error) { return error }
}

for (const value of [${[...NAMES].join(', ')}]) add(value)
if (typeof globalThis === 'object') add(globalThis)
add(require)
add(library)

// What syntax gives without a name.
const Iterator = getPrototypeOf(getPrototypeOf([].values())).constructor
const made = [
  function () {}, () => {}, async () => {}, function* () {}, async function* () {}, class {},
  getPrototypeOf((function* () {})()), getPrototypeOf((async function* () {})()),
  (function () { return arguments })(1), [], {}, /a/, /(?<x>a)/d.exec('a'), Object(1n), Object(Symbol.iterator), Object(1), Object('a'),
  [][Symbol.iterator](), new Map().entries(), new Set().values(), ''[Symbol.iterator](), 'a'.matchAll(/a/g), new Float64Array(1).values(),
  [].values().map?.((x) => x), Iterator.from?.({ next() {} }), Iterator.concat?.([]),
  new Float64Array(1), new Float64Array(1).buffer, Promise.resolve(1), Promise.withResolvers?.(), Object.groupBy?.([1], () => 1), JSON.rawJSON?.('1'),
  (() => {}).bind(null),
]
const failed = [
  () => null.x, () => notThere, () => { (function f() { f() })() }, () => new Array(-1), () => JSON.parse('{'), () => new RegExp('('),
  () => 1n / 0n, () => 'x'.repeat(-1), () => 'x'.repeat(2 ** 31), () => { const c = 1; c = 2 }, () => new Float64Array(2 ** 53),
  () => { using it = { [Symbol.dispose]() { throw 1 } }; throw 2 },
  // The error of many promises, without waiting for one.
  () => { Promise.any.call(class { static resolve() {} constructor(run) { run(() => {}, (error) => { throw error }) } }, []) },
]
made.push(...failed.map(caught))
made.forEach(addShared)
for (const shared of [((texts) => texts)\`x\`, ((texts) => texts.raw)\`x\`, Array[Symbol.species], Array.prototype[Symbol.unscopables]]) add(shared)

let open = 0, kept = 0, odd = 0
const readBy = (get, self) => {
  let value
  try {
    value = get.call(self)
    if (get.call(self) !== value) return addShared(value) // a new one each time
  } catch { return }
  add(value)
}
const keeps = (object, get, set) => ['7.5', 7].some((value) => {
  try {
    const before = get.call(object)
    set.call(object, value)
    if (get.call(object) !== value || before === value) return false
    set.call(object, before)
    return true
  } catch { return false }
})
const call = (run, ...values) => {
  let value
  try { value = run(...values) } catch { return }
  if (value instanceof Promise) value.catch(() => {})
  addShared(value)
  if (typeof value === 'function' && String(value).includes('return 1')) odd++ // it has made code of a text
}
while (queue.length > 0) {
  const object = queue.shift()
  add(getPrototypeOf(object))
  for (const { value, get, set } of partsOf(object)) {
    add(value)
    add(get)
    add(set)
    if (get) for (const self of [object, undefined]) readBy(get, self)
    if (get && set && keeps(object, get, set)) kept++
  }
  if (!isFrozen(object)) open++
  if (hasOwn(object, 'Array') && hasOwn(object, 'JSON')) odd++ // the global object
  if (typeof object !== 'function' || ours.has(object)) continue
  if (shouldBeGone.test(getOwnPropertyDescriptors(object).name?.value)) odd++
  call(object)
  call(object, 'return 1')
}
exports.default = {
  plots: { reached: { type: 'line' }, open: { type: 'line' }, kept: { type: 'line' }, odd: { type: 'line' } },
  start: () => () => ({ reached: seen.size, open, kept, odd }),
}`;
