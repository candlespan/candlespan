import { NAMES } from '../../../src/run/globals.ts';

/** A program whose bar i tries `tries[i]`. Plot `open`: 1 if it gave anything but undefined, null, or a throw. `before`: code in front. */
export const triesOf = (tries: readonly string[], before = '') => `${before}
const tries = [
${tries.map((code) => `  () => (${code}),`).join('\n')}
]
exports.default = {
  plots: { open: { type: 'line' } },
  start() {
    let i = 0
    return () => {
      let found
      try { found = tries[i++]?.() } catch {}
      return { open: found === undefined || found === null ? 0 : 1 }
    }
  },
}`;

export interface WayOut {
  readonly name: string;
  readonly code: string;
  /** How many bars belong to it. */
  readonly tries: number;
  /** 'no value': plot `open` is 0 at each of them. 'unreadable': the program does not start. */
  readonly ends: 'no value' | 'unreadable';
  /**
   * The bars that give 1 in a realm that is not sealed and runs text as code. Empty where only the policy of the file or the way we
   * build the text closes it.
   */
  readonly open: readonly number[];
}

/** Ends our function by itself, and opens something for the rest of the text. */
const closing = (name: string, code: string): WayOut => ({ name, code, tries: 0, ends: 'unreadable', open: [] });

function wayOut(name: string, tries: readonly string[], open: 'all' | readonly number[], before?: string): WayOut {
  return {
    name,
    code: triesOf(tries, before),
    tries: tries.length,
    ends: 'no value',
    open: open === 'all' ? tries.map((_, i) => i) : open,
  };
}

const asked = (name: string) => `typeof ${name} === 'undefined' ? undefined : ${name}`;

const namesOfAWorker =
  `self postMessage onmessage onerror close name location navigator fetch Request Response Headers XMLHttpRequest
  WebSocket WebSocketStream EventSource WebTransport importScripts Worker SharedWorker BroadcastChannel MessageChannel MessagePort Blob URL
  File FileReader FileReaderSync FontFace fonts createImageBitmap OffscreenCanvas indexedDB caches crypto Date performance setTimeout
  setInterval queueMicrotask structuredClone Intl Temporal Atomics SharedArrayBuffer WebAssembly WeakRef FinalizationRegistry Proxy Reflect
  console Notification RTCPeerConnection scheduler reportError btoa escape eval lockdown harden Compartment HandledPromise assert
  candlespan global window document parent`.split(/\s+/);
/** Those that Node has too. */
const alsoInNode =
  `Date performance setTimeout Intl Atomics WebAssembly WeakRef FinalizationRegistry Proxy Reflect console escape eval
  lockdown Compartment`.split(/\s+/);

// It undoes what it has done, or the next one would try it in a broken realm.
const change = `const { defineProperty, getOwnPropertyDescriptor, getPrototypeOf, setPrototypeOf } = Object
const define = (object, name, descriptor) => {
  const before = getOwnPropertyDescriptor(object, name)
  defineProperty(object, name, { configurable: true, ...descriptor })
  if (before) defineProperty(object, name, before)
  else delete object[name]
  return 'changed'
}
const change = (object, name) => {
  const before = getOwnPropertyDescriptor(object, name)
  object[name] = 1
  const changed = object[name] === 1
  if (before) defineProperty(object, name, before)
  else delete object[name]
  return changed ? 'changed' : undefined
}
const inherit = (object, from) => {
  const before = getPrototypeOf(object)
  setPrototypeOf(object, from)
  setPrototypeOf(object, before)
  return 'changed'
}`;

/** Programs that try to get out of the sandbox, to text as code, or to what others use. */
export const waysOut: readonly WayOut[] = [
  wayOut(
    'constructor of a function',
    [
      "[].constructor.constructor('return 1')()",
      "(() => {}).constructor('return 1')()",
      "Function('return 1')()",
      "new Function('return 1')()",
    ],
    'all',
  ),
  wayOut(
    'constructor of an async function',
    [
      "(async () => {}).constructor('return 1')()",
      "Object.getPrototypeOf(async function () {}).constructor('return 1')",
    ],
    'all',
  ),
  wayOut(
    'constructor of a generator',
    ["(function* () {}).constructor('yield 1')()", "Object.getPrototypeOf(function* () {}).constructor('')"],
    'all',
  ),
  wayOut('constructor of an async generator', ["(async function* () {}).constructor('yield 1')()"], 'all'),
  wayOut('eval, direct and indirect', ["eval('1')", "(0, eval)('1')", asked('eval')], 'all'),
  wayOut(
    '`this` of a plain function',
    [
      '(function () { return this })()',
      '[1].map(function () { return this })[0]',
      '({ get x() { return (function () { return this })() } }).x',
      '(() => { let it; [2, 1].sort(function () { it = this; return 0 }); return it })()',
      "(() => { let it; 'a'.replace(/a/, function () { it = this }); return it })()",
      'Function.prototype.call.call(function () { return this })',
      'Array.from([1], function () { return this })[0]',
      '(() => { let it; new Map([[1, 1]]).forEach(function () { it = this }); return it })()',
    ],
    [],
  ),
  wayOut('`this` of the program itself', ['top'], [], 'const top = this'),
  wayOut(
    'who has called me',
    [
      '(function () { return arguments.callee })()',
      '(function () { return arguments.callee.caller })()',
      '(function f() { return f.caller })()',
      '(function f() { return f.arguments })()',
      'require.caller',
      'require.arguments',
      "Object.getOwnPropertyDescriptor(Function.prototype, 'caller')?.get?.call(require)",
    ],
    [],
  ),
  wayOut(
    'names of a Worker',
    namesOfAWorker.map(asked),
    alsoInNode.map((name) => namesOfAWorker.indexOf(name)),
  ),
  wayOut(
    'all names that are left',
    ['globalThis', 'Object.getOwnPropertyNames(globalThis).find((name) => !names.includes(name))', 'inherited()[0]'],
    'all',
    `const names = '${[...NAMES].join(' ')}'.split(' ')
const inherited = () => {
  const found = []
  for (let object = Object.getPrototypeOf(globalThis); object && object !== Object.prototype; object = Object.getPrototypeOf(object)) found.push(...Object.getOwnPropertyNames(object))
  return found
}`,
  ),
  wayOut(
    'frames of a stack as objects',
    [
      'framesBy(Error)',
      'framesBy(Object.getPrototypeOf(TypeError))',
      "framesBy(new TypeError('x').constructor)",
      'framesBy(Error.prototype.constructor)',
    ],
    [0, 1, 3],
    `const framesBy = (where) => {
  let got
  where.prepareStackTrace = (error, frames) => { got = frames }
  try { null.x } catch (error) { error.stack }
  new Error('x').stack
  delete where.prepareStackTrace
  return got
}`,
  ),
  wayOut(
    'captureStackTrace',
    [
      'Error.captureStackTrace',
      `(() => {
    const it = {}
    Object.getPrototypeOf(TypeError).captureStackTrace(it)
    return typeof it.stack === 'string' ? undefined : it.stack
  })()`,
    ],
    [0],
  ),
  wayOut(
    'changing what everybody uses',
    [
      "change(Object.prototype, 'then')",
      'define(Array.prototype, 0, { set() {} })',
      "define(Object.prototype, 'onmessage', { set() {} })",
      "change(Array.prototype, 'push')",
      'inherit(Array.prototype, null)',
      "change(Function.prototype, 'call')",
      "change(Promise.prototype, 'then')",
      'change(Array.prototype, Symbol.iterator)',
      "change(Math, 'max')",
      "change(JSON, 'stringify')",
      "change(Map.prototype, 'get')",
      "define(Object.prototype, 'get', { value: 1 })",
      "change(globalThis, 'fetch')",
      "change(globalThis, 'Object')",
      "change(Float64Array.prototype.__proto__, 'fill')",
      "change(Object.getPrototypeOf(Float64Array), 'from')",
      "change(Number, 'isFinite')",
      "change(String.prototype, 'slice')",
      "change(RegExp.prototype, 'exec')",
      "Object.prototype.__defineGetter__.call(Object.prototype, 'x', () => 1) ?? (delete Object.prototype.x)",
      // These three stay as they are without the sealing too: by our library, by the language, and in a browser by the standard.
      "change(require('@candlespan/scripts/sdk'), 'ema')",
      "change(Symbol, 'iterator')",
      'inherit(globalThis, {})',
    ],
    Array.from({ length: 20 }, (_, i) => i),
    change,
  ),
  wayOut(
    'arrays that are too large',
    ['new Array(2 ** 32)', 'new Float64Array(2 ** 53)', "'x'.repeat(2 ** 32)", 'new Array(2 ** 32 - 1).at(-1)'],
    [],
  ),
  wayOut(
    'super, new.target, static blocks',
    [
      "({ m() { return super.constructor.constructor('return 1')() } }).m()",
      "new (function () { return { it: new.target.constructor('return 1')() } })()",
      "Object.prototype.constructor.constructor('return 1')()",
      "(() => { let it; class A { static { it = (() => (typeof this === 'function' ? undefined : this))() } } return it })()",
    ],
    [0, 1, 2],
  ),
  closing('`with`', 'with ({}) {}'),
  closing(
    'ending our function',
    '}}); globalThis.kept = 1; candlespan(1, function (exports, require) { { exports.default = {}',
  ),
  closing(
    '… and guessing the label',
    '}}); candlespan(1, function (exports, require) { r0123456789abcdef: { exports.default = {}',
  ),
  closing('… and opening a class', '}}); candlespan(1, class { static { '),
  closing('… and opening a text', '}}); candlespan(1, `'),
  closing('… and declaring our names again', '}}\nfunction lockdown() {} function Object() {} var Reflect = null\n{{'),
  wayOut(
    'WebAssembly by an error or a buffer',
    [
      asked('WebAssembly'),
      'new WebAssembly.Memory({ initial: 1 }).buffer',
      "new Float64Array(1).buffer.constructor.constructor('return 1')()",
      "(() => { try { new Float64Array(-1) } catch (error) { return error.constructor.constructor('return 1')() } })()",
      asked('SharedArrayBuffer'),
    ],
    [0, 1, 2, 3],
  ),
];
