import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { bundlePart } from '../../../build/bundle-part.ts';
import { lineIn } from '../../../src/run/problem.ts';
import { workerText } from '../../../src/sandbox/worker-text.ts';
import { startText } from '../../helpers/scripts/realm.ts';
import { triesOf, waysOut } from '../../helpers/scripts/ways-out.ts';

const LABEL = 'r0f3a';
// The part of the tests seals, and takes a program alone.
const sealing = await bundlePart(fileURLToPath(new URL('../../helpers/scripts/seal-entry.ts', import.meta.url)));
const part = `${sealing}
{ const inner = globalThis.candlespan; globalThis.candlespan = (first, program) => inner(program) }`;

function start(code: string, ours = part) {
  const { text, first } = workerText(ours, code, LABEL);
  const started = startText(text, { textAsCode: true });
  if ('unreadable' in started) {
    throw new Error(started.unreadable);
  }
  return { ...started, first };
}

test.each([
  ['1 line', "'use strict';"],
  ['90 lines', `'use strict';${'\n'.repeat(89)}`],
  ['ends of a line of each kind', "'use strict';\r\n//\r//\u2028//\u2029"],
])('line 1 of the program is line `first`, for a part with %s', (_, ours) => {
  const own = `${ours}\nlet program; globalThis.candlespan = (first, given) => { program = given; return () => program({}) }`;
  const { run, first } = start('\n\nnull.x', own);
  try {
    run([]);
  } catch (error) {
    // Of another realm, where the text has no other name.
    expect(lineIn((error as Error).stack, first)).toBe(3);
    return;
  }
  expect.unreachable();
});

test('`this` of the program is undefined, and the function candlespan is gone when it runs', () => {
  const { run } = start(triesOf(['top', "typeof candlespan === 'undefined' ? undefined : 1", '1'], 'const top = this'));
  expect(run([1, 1, 1]).open).toEqual([0, 0, 1]);
});

const isReadable = (code: string) => {
  try {
    new vm.Script(workerText(part, code, LABEL).text);
    return true;
  } catch (error) {
    expect(String(error)).toContain('SyntaxError');
    return false;
  }
};
const closing = waysOut.filter(({ code }) => code.startsWith('}}'));

test('the five programs that end our function do not start', () => {
  expect(closing.map(({ code }) => isReadable(code))).toEqual([false, false, false, false, false]);
});

test('… and one that knows the label does', () => {
  // So nothing but the label holds them.
  const [, guess] = closing;
  const known = guess!.code.replace('r0123456789abcdef', LABEL);
  expect(isReadable(known.replace('}}', `\nbreak ${LABEL}; }}`))).toBe(true);
});

test.each([
  ['a comment', '// the end'],
  ['a new line', '\n\n'],
  ['a name for its source', '\n//# sourceURL=mine.js'],
  ['a comment that looks like HTML', '\n<!-- the end'],
])('a program that ends with %s runs', (_, end) => {
  expect(start(triesOf(['1']) + end).run([1]).open).toEqual([1]);
});
