import { expect, test } from 'vitest';
import { reach, type History } from '../../../src/run/reach.ts';
import { usesOf } from '../../../src/run/uses.ts';
import { walk, type RunnableProgram } from '../../../src/run/walk.ts';
import { UPS_MINUS_DOWNS } from '../../helpers/scripts/memory-scripts.ts';
import { FIRST, market, scriptBars, scriptOf } from '../../helpers/scripts/program.ts';

const all = scriptBars(32_000);
const NOVOLUME = all.slice(0, 5000).map((bar) => ({ ...bar, volume: NaN }));
const average = (length: number) =>
  scriptOf(`start() { const mean = _script.sma(${length}); return ({ close }) => ({ value: mean(close) }) }`);

/** What it says, over the newest bars, and from which bars on it has walked. */
function ask(program: RunnableProgram, bars = all.slice(-5000), history: Partial<History> = {}) {
  const from: number[] = [];
  const run = (first: number) => (
    from.push(first),
    walk(program, bars, { inputs: {}, market }, FIRST, undefined, first)
  );
  const found = reach(run, bars, usesOf(String(program)), { complete: false, last: false, warmup: null, ...history });
  return {
    from,
    more: 'more' in found ? found.more : undefined,
    warmup: 'warmup' in found ? found.warmup : undefined,
    problem: 'problem' in found ? found.problem : undefined,
  };
}

test('one walk if there is nothing older, or if it was measured before', () => {
  expect(ask(UPS_MINUS_DOWNS, undefined, { complete: true })).toMatchObject({ from: [0], warmup: 5000 });
  expect(ask(UPS_MINUS_DOWNS, undefined, { warmup: 300 })).toMatchObject({ from: [0], warmup: 300 });
});

test('history "all" is not measured', () => {
  const program = scriptOf('history: "all", start() { return ({ close }) => ({ value: close }) }');
  expect(ask(program)).toMatchObject({ from: [0], more: 10_000 });
  expect(ask(program, undefined, { complete: true }).more).toBeUndefined();
});

test('an average: twice its length is not certain. With too few bars it asks for more', () => {
  expect(ask(average(200)).warmup).toBe(2 * 199);
  expect(ask(average(200), all.slice(-800)).more).toBe(1000);
  expect(ask(average(6000)).more).toBe(10_000);
  expect(ask(average(6000), all).warmup).toBe(2 * 5999);
});

test('NaN and no value anywhere: more. A line that is off by null, or that wants a volume that nobody has, does not wait', () => {
  const two = (value: string, from = '') =>
    scriptOf(
      `start() { return ({ close${from} }) => ({ value: close, other: ${value} }) }`,
      '{ value: {}, other: {} }',
    );
  expect(ask(two('NaN')).more).toBe(10_000);
  // There will be no more, and the other line is good.
  expect(ask(two('NaN'), undefined, { last: true }).warmup).toBe(0);
  expect(ask(two('null')).warmup).toBe(0);
  expect(ask(two('volume', ', volume'), NOVOLUME).warmup).toBe(0);
  const nothing = scriptOf('start() { return () => ({ value: NaN }) }');
  expect(ask(nothing, undefined, { last: true }).more).toBe(10_000);
});

test('17 walks over 32,000 bars see 408,000 of them, as 12.75 walks do', () => {
  const { from } = ask(average(10), all);
  expect(from).toHaveLength(17);
  expect(from.reduce((sum, first) => sum + all.length - first, 0)).toBe(408_000);
});

test('walks that never agree end at the first later start', () => {
  expect(ask(UPS_MINUS_DOWNS)).toMatchObject({ from: [0, 156], more: 10_000 });
});

test('the problem of a later walk is the answer', () => {
  const program = scriptOf(
    'start() { let first = NaN; return ({ time }) => { if (Number.isNaN(first)) first = time; if (first === 27469) null.x; return { value: time } } }',
  );
  const { from, problem } = ask(program);
  expect(from).toHaveLength(4);
  expect(problem).toMatchObject({ line: 2 });
});

test('with days, and none begins: more, without a walk', () => {
  const program = scriptOf('start() { return ({ newDay }) => ({ value: newDay ? 1 : 0 }) }');
  expect(ask(program, all.slice(100, 600))).toMatchObject({ from: [], more: 1000 });
});
