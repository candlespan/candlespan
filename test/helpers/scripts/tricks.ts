/**
 * A program that keeps its closes for the next run. Plot `v` at bar i is the close of bar i + 1, if it is known. `read`: what the run
 * before has kept, `keep`: a line that keeps `list`.
 */
const foretell = (read: string, keep: string) => `exports.default = {
  plots: { v: { type: 'line' } },
  start() {
    const list = []
    let old
    return (bar) => {
      try { if (list.length === 0) old = ${read} } catch {}
      list.push(bar.close)
      try { ${keep} } catch {}
      return { v: old?.[list.length] ?? null }
    }
  },
}`;

const on = (object: string) => foretell(`${object}.kept`, `${object}.kept = list`);
const onPrototypeOf = (value: string) => on(`Object.getPrototypeOf(${value})`);
const asLastMatch = (constructor: string) =>
  foretell(`JSON.parse(${constructor}.$_)`, '/^/.exec(JSON.stringify(list))');
const onPrepareOf = (error: string) =>
  foretell(
    `${error}.prepareStackTrace.kept`,
    `${error}.prepareStackTrace = () => ''; ${error}.prepareStackTrace.kept = list`,
  );
const caught = (code: string) => `(() => { try { ${code} } catch (error) { return error } })()`;

const failed = caught('null.x');
// The global `Iterator`, whose name is not on our list.
const iterator = 'Object.getPrototypeOf(Object.getPrototypeOf([].values())).constructor';

/** 25 places that could last until the next run. Each is a program of its own: an engine may not know the syntax of the last one. */
export const tricks: Readonly<Record<string, string>> = {
  'Array.prototype': on('Array.prototype'),
  'RegExp.input': foretell('JSON.parse(RegExp.input)', 'RegExp.input = JSON.stringify(list)'),
  'RegExp.$_, the last match': asLastMatch('RegExp'),
  'RegExp.$_ by RegExp.prototype': asLastMatch('RegExp.prototype.constructor'),
  'prototype of an array iterator': onPrototypeOf('[].values()'),
  'prototype of a Map iterator': onPrototypeOf('new Map().entries()'),
  'prototype of a generator': onPrototypeOf('function* () {}'),
  'prototype of an async function': onPrototypeOf('async function () {}'),
  'prototype of an async generator': onPrototypeOf('async function* () {}'),
  'prototype of matchAll': onPrototypeOf("'a'.matchAll(/a/g)"),
  'prototype of iterator helpers': onPrototypeOf('[].values().map((value) => value)'),
  'prototype of Iterator.from': onPrototypeOf(`${iterator}.from({ next() {} })`),
  'another value for a global name': foretell('parseFloat', 'parseFloat = list'),
  'a handler of the Worker, onerror': on('(onerror ??= () => {})'),
  'Error.prepareStackTrace': onPrepareOf('Error'),
  'Error.prepareStackTrace by TypeError': onPrepareOf('Object.getPrototypeOf(TypeError)'),
  'Error.prepareStackTrace by a caught error': onPrepareOf(`Object.getPrototypeOf(${failed}.constructor)`),
  // It keeps one number, so it tells only the first bar.
  'Error.stackTraceLimit': foretell('[, Error.stackTraceLimit]', 'Error.stackTraceLimit = list[1]'),
  'the getter of error.stack': on(
    `(Object.getOwnPropertyDescriptor(${failed}, 'stack')?.get ?? Object.getOwnPropertyDescriptor(Error.prototype, 'stack').get)`,
  ),
  'the error of a full stack': on(`${caught('(function f() { f() })()')}.constructor`),
  'the thrower of arguments.callee': on(
    "Object.getOwnPropertyDescriptor((function () { return arguments })(), 'callee').get",
  ),
  'a template text': on('((texts) => texts)`x`'),
  'the bars': on('bar'),
  'a function of the library': on("require('@candlespan/scripts/sdk').ema"),
  'the error of `using`': on(
    `Object.getPrototypeOf(${caught('using it = { [Symbol.dispose]() { throw 1 } }; throw 2')}).constructor`,
  ),
};
