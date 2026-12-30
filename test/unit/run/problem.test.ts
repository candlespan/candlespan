import { describe, expect, test } from 'vitest';
import { lineIn, problemOf } from '../../../src/run/problem.ts';

describe('the line in a stack', () => {
  // As the engines gave them in a sealed Worker, without the last frames of Firefox. Line 1 of the program is line 126, and
  // our part ends above it.
  const FIRST = 126;
  test.each([
    [
      'null.x',
      4,
      "TypeError: Cannot read properties of null (reading 'x')\n  at Object.start (blob:null/d24ac839:129:13)\n  at MessagePort.work (blob:null/d24ac839:80:81)",
      'start@blob:null/f86c68c8:129:1\nwork@blob:null/f86c68c8:80:81\nEventHandlerNonNull*global.$@blob:null/f86c68c8:119:5\n',
      'start@blob:null/a8902f76:129:12\nwork@blob:null/a8902f76:80:86',
    ],
    [
      'its own error',
      3,
      'Error: own\n  at new Error (blob:null/a66ef102:42:55)\n  at Object.start (blob:null/a66ef102:128:7)\n  at MessagePort.work (blob:null/a66ef102:80:81)',
      'Error@blob:null/f0178151:42:55\nstart@blob:null/f0178151:128:7\nwork@blob:null/f0178151:80:81\n',
      'construct@[native code]\nError@blob:null/f8dd9d0a:42:64\nstart@blob:null/f8dd9d0a:128:16\nwork@blob:null/f8dd9d0a:80:86',
    ],
    [
      'an error of ours',
      4,
      'TypeError: ema() needs a number, for example bar.close\n  at blob:null/5794f8a6:13:132\n  at Object.start (blob:null/5794f8a6:129:1)\n  at MessagePort.work (blob:null/5794f8a6:80:81)',
      'ema/<@blob:null/7efd6448:13:132\nstart@blob:null/7efd6448:129:2\nwork@blob:null/7efd6448:80:81\n',
      '@blob:null/cf14cabd:13:145\nstart@blob:null/cf14cabd:129:2\nwork@blob:null/cf14cabd:80:86',
    ],
    [
      'in a callback',
      2,
      'ReferenceError: notThere is not defined\n  at blob:null/bcf499da:127:7\n  at blob:null/bcf499da:126:124\n  at MessagePort.work (blob:null/bcf499da:80:88)',
      'start/</<@blob:null/acbb48c8:127:7\nstart/<@blob:null/acbb48c8:126:124\nwork@blob:null/acbb48c8:80:88\n',
      '@blob:null/13385a20:127:15\nmap@[native code]\nwork@blob:null/13385a20:80:88',
    ],
    [
      'a full stack',
      2,
      'RangeError: Maximum call stack size exceeded\n  at f (blob:null/c7605d90:127:11)\n  at f (blob:null/c7605d90:127:17)\n  at f (blob:null/c7605d90:127:17)',
      'f@blob:null/56dcb315:127:17\nf@blob:null/56dcb315:127:17\nf@blob:null/56dcb315:127:17\n',
      'f@blob:null/bd057c3e:127:18\nf@blob:null/bd057c3e:127:18\nf@blob:null/bd057c3e:127:18',
    ],
    [
      'with a sourceURL',
      4,
      "TypeError: Cannot read properties of null (reading 'x')\n  at script.js:129:37\n  at script.js:129:72\n  at MessagePort.work (script.js:80:88)",
      'start/</stack<@script.js:129:32\nstart/<@script.js:129:72\nwork@script.js:80:88\n',
      '@blob:null/c3b4ca64:129:36\n@blob:null/c3b4ca64:129:72\nwork@blob:null/c3b4ca64:80:88',
    ],
  ])('%s: line %i in Chromium, Firefox and WebKit', (_, line, ...stacks) => {
    expect(stacks.map((stack) => lineIn(stack, FIRST))).toEqual([line, line, line]);
  });

  test('the first line of the program is one, the line above it is none', () => {
    expect(lineIn('at a.js:126:1', FIRST)).toBe(1);
    expect(lineIn('at a.js:125:1', FIRST)).toBeNull();
  });

  test.each([undefined, null, 5, '', 'at a.js', 'Error: at 9:300:15 it ended', { toString: () => 'at a.js:129:1' }])(
    '%s has none',
    (stack) => {
      expect(lineIn(stack, FIRST)).toBeNull();
    },
  );
});

// Our part is minified and ends on line 2, so hours, minutes and seconds can be lines of the program too.
describe('the line, with line 1 of the program on line 3', () => {
  const FIRST = 3;
  // Whole, as the engines gave them in a Worker that is not sealed. Firefox goes on with those who have set our handlers.
  const HANDLERS =
    'h.candlespan/h.onmessage/r.onmessage@blob:null/de24bd0f:2:3323\nEventHandlerNonNull*h.candlespan/h.onmessage@blob:null/de24bd0f:2:3294\nEventHandlerNonNull*h.candlespan@blob:null/de24bd0f:2:3261\n@blob:null/de24bd0f:3:11\n';
  test.each([
    [
      'its own error with a time at the end',
      3,
      'Error: No price at 09:30:00\n    at Object.start (blob:null/0d98b334:5:7)\n    at p (blob:null/0d98b334:2:2494)\n    at r.onmessage (blob:null/0d98b334:2:3322)',
      `v@blob:null/de24bd0f:2:3053\nstart@blob:null/de24bd0f:5:7\np@blob:null/de24bd0f:2:2494\n${HANDLERS}`,
      'start@blob:null/f4143b50:5:16\np@blob:null/f4143b50:2:2499\n@blob:null/f4143b50:2:3323',
    ],
    [
      '"start" gives nothing, and no line of the program is running',
      null,
      'Error\n    at v (blob:null/f0997f64:2:3053)\n    at s (blob:null/f0997f64:2:1494)\n    at Object.l [as stop] (blob:null/f0997f64:2:1518)\n    at p (blob:null/f0997f64:2:2592)\n    at r.onmessage (blob:null/f0997f64:2:3322)',
      `v@blob:null/de24bd0f:2:3053\ns@blob:null/de24bd0f:2:1494\nl@blob:null/de24bd0f:2:1518\np@blob:null/de24bd0f:2:2592\n${HANDLERS}`,
      'v@blob:null/576df4d7:2:3062\ns@blob:null/576df4d7:2:1499\nl@blob:null/576df4d7:2:1519\np@blob:null/576df4d7:2:2596\n@blob:null/576df4d7:2:3323',
    ],
  ])('%s: %s in Chromium, Firefox and WebKit', (_, line, ...stacks) => {
    expect(stacks.map((stack) => lineIn(stack, FIRST))).toEqual([line, line, line]);
  });

  test('its own error with a time at the end, in a sealed Worker, with line 1 of the program on line 6', () => {
    const stacks = [
      'Error: No price at 09:30:00\n  at new Error (blob:null/74b9ebc5:4:1024)\n  at Object.start (blob:null/74b9ebc5:8:13)\n  at O (blob:null/74b9ebc5:5:1614)\n  at A.onmessage (blob:null/74b9ebc5:5:2334)',
      'n@blob:null/1fa1c472:4:1024\nstart@blob:null/1fa1c472:8:13\nO@blob:null/1fa1c472:5:1614\nA.candlespan/A.onmessage@blob:null/1fa1c472:5:2335\nEventHandlerNonNull*A.candlespan@blob:null/1fa1c472:5:2311\n@blob:null/1fa1c472:6:11\n',
      'construct@[native code]\nn@blob:null/13d5f306:4:1025\nstart@blob:null/13d5f306:8:22\nO@blob:null/13d5f306:5:1619\n@blob:null/13d5f306:5:2335',
    ];
    expect(stacks.map((stack) => lineIn(stack, 6))).toEqual([3, 3, 3]);
  });

  test.each([
    ['whose first line ends in a time', 'No price at 14:45:59\nand none after it'],
    ['that ends in a ratio', 'ratio 1:10:3'],
    ['that was another one when the stack was made', 'Bar 5: No price at 09:30:00', 'No price at 09:30:00'],
  ])('a message %s', (_, message, before = message) => {
    // As `ses` and as V8 write them.
    for (const at of ['  at', '    at']) {
      const stack = `Error: ${before}\n${at} Object.start (blob:null/0d98b334:5:7)\n${at} p (blob:null/0d98b334:2:2494)`;
      expect(problemOf({ name: 'Error', message, stack }, FIRST).line).toBe(3);
    }
  });

  test('who has set a handler is not looked at, and a * in the name of a function is none', () => {
    expect(lineIn('v@a.js:2:1\nsetTimeout handler*f@a.js:9:1', FIRST)).toBeNull();
    expect(lineIn('v@a.js:2:1\nEventListener.handleEvent*f@a.js:9:1', FIRST)).toBeNull();
    expect(lineIn('Error\n    at Object.a*b (a.js:4:1)', FIRST)).toBe(2);
  });
});

const problem = (text: string, line: number | null = null) => ({ text: '{problem}', values: { problem: text }, line });

test('an error: its name, its message and its line', () => {
  const thrown = { name: 'TypeError', message: 'x is not a function', stack: 'start@a.js:12:1' };
  expect(problemOf(thrown, 10)).toEqual(problem('TypeError: x is not a function', 3));
  expect(problemOf(new RangeError('too large'), 1e9)).toEqual(problem('RangeError: too large'));
  expect(problemOf(new Error(), 1e9)).toEqual(problem('Error'));
});

test.each([
  [undefined, 'undefined'],
  [null, 'null'],
  [5, '5'],
  ['text', 'text'],
  [{}, '[object Object]'],
  [Symbol('a'), 'Symbol(a)'],
])('nothing, null, 5, "text", an object without a name: %o', (thrown, text) => {
  expect(problemOf(thrown, 1)).toEqual(problem(text));
});

describe('an object full of traps', () => {
  const trap = () => {
    throw new Error('trap');
  };
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  test.each([
    ['name', Object.defineProperty({ message: 'a' }, 'name', { get: trap })],
    ['message', Object.defineProperty({ name: 'a' }, 'message', { get: trap })],
    ['the text of its name', { name: { toString: trap }, message: 'a' }],
    ['toString', { toString: trap }],
    ['no way to a text', Object.create(null)],
    ['a revoked proxy', revoked.proxy],
  ])('%s: "cannot be read"', (_, thrown) => {
    expect(problemOf(thrown, 1)).toEqual(problem('cannot be read'));
  });

  test('stack: it has no line', () => {
    const thrown = Object.defineProperty({ name: 'Error', message: 'a' }, 'stack', { get: trap });
    expect(problemOf(thrown, 1)).toEqual(problem('Error: a'));
  });

  test('each is read once', () => {
    const read: PropertyKey[] = [];
    const thrown = new Proxy(
      { name: 'Error', message: 'a', stack: '' },
      { get: (target, key) => (read.push(key), Reflect.get(target, key)) },
    );
    problemOf(thrown, 1);
    expect(read.sort()).toEqual(['message', 'name', 'stack']);
  });
});

test('a message of 5,000 characters is cut to 200, a name to 40, any other text to 200', () => {
  const long = 'x'.repeat(5000);
  expect(problemOf({ name: long, message: long }, 1)).toEqual(problem(`${'x'.repeat(40)}: ${'x'.repeat(200)}`));
  expect(problemOf(long, 1)).toEqual(problem('x'.repeat(200)));
});
