import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { bundlePart } from '../../../build/bundle-part.ts';
import { STEPS, type StepName } from '../../../src/run/seal.ts';
import { reach } from '../../helpers/scripts/reach.ts';
import { realm, type RealmOptions } from '../../helpers/scripts/realm.ts';
import { tricks } from '../../helpers/scripts/tricks.ts';
import { triesOf } from '../../helpers/scripts/ways-out.ts';

const part = await bundlePart(fileURLToPath(new URL('../../helpers/scripts/seal-entry.ts', import.meta.url)));
const closes = Array.from({ length: 50 }, (_, i) => 100 + ((i * 7) % 50)); // no two are the same

function start(code: string, options?: RealmOptions, ours = part) {
  const started = realm(ours, code, options);
  if ('unreadable' in started) {
    throw new Error(started.unreadable);
  }
  return started;
}

/** How many of the 49 next bars the second run knows. */
function told(trick: string, options?: RealmOptions, ours?: string): number {
  const { run } = start(tricks[trick]!, options, ours);
  run(closes);
  return run(closes).v!.filter((value, i) => value === closes[i + 1]).length;
}
const names = Object.keys(tricks);
const each = (count: (trick: string) => number) => Object.fromEntries(names.map((name) => [name, count(name)]));

test('sealed: none of 25 tricks tells a bar', () => {
  expect(names).toHaveLength(25);
  expect(each((name) => told(name))).toEqual(each(() => 0));
});

test('not sealed: 20 of the 25 tell bars', () => {
  expect(each((name) => told(name, { without: 'all' }))).toEqual({
    ...each(() => 49),
    'Error.stackTraceLimit': 1,
    // The file of `ses` freezes this one in V8 as soon as it is loaded. The others are frozen by the language and by our part.
    'the getter of error.stack': 0,
    'the thrower of arguments.callee': 0,
    'a template text': 0,
    'the bars': 0,
    'a function of the library': 0,
  });
});

test('a handler of the Worker tells bars if only its name is left', () => {
  // It cannot be deleted. `[]`: all steps, but without the check, which would start nothing.
  const lasting = `'use strict'; Object.defineProperty(globalThis, 'onerror', { configurable: false })\n${part}`;
  expect(told('a handler of the Worker, onerror', { without: [] }, lasting)).toBe(49);
});

// As a browser that does not know `using` yet. Its error inherits from the `Error` of the engine, so with it `gone` freezes that one too.
const beforeUsing = `'use strict'; delete globalThis.SuppressedError\n${part}`;

/** What a program finds without each step, at least. */
const heldBack: Record<StepName, readonly [least: number, found: (options: RealmOptions) => number]> = {
  chance: [1, (options) => start(triesOf(['Math.random']), options).run([1]).open![0]!],
  lockdown: [49, (options) => told('Array.prototype', options)],
  error: [
    49 + 1,
    (options) =>
      told('Error.prepareStackTrace', options, beforeUsing) + told('Error.stackTraceLimit', options, beforeUsing),
  ],
  names: [1, (options) => start(reach, options).run([1]).odd![0]!],
  gone: [49, (options) => told('the error of `using`', options)],
  freeze: [49, (options) => told('another value for a global name', options)],
};

test.each(STEPS)('each step is needed: %s', (step) => {
  const [least, found] = heldBack[step];
  expect(found({})).toBe(0);
  expect(found({ without: [step] })).toBeGreaterThanOrEqual(least);
});
