// The promise: what a script shows is the value of a run over far more bars, or it says that it needs more. MARKETS=200 tries it in more.
import { expect, test } from 'vitest';
import { largestOf, differs } from '../../../src/nearly.ts';
import { calendarOf } from '../../../src/run/calendar.ts';
import { reach } from '../../../src/run/reach.ts';
import { scriptBar, type ScriptBar } from '../../../src/run/script-bar.ts';
import { usesOf } from '../../../src/run/uses.ts';
import { walk, type RunnableProgram, type Walked } from '../../../src/run/walk.ts';
import { generateBars } from '../../helpers/bars.ts';
import { HIGH_OF_YESTERDAY, MEMORY_SCRIPTS, UPS_MINUS_DOWNS } from '../../helpers/scripts/memory-scripts.ts';
import { FIRST, lineOf, market } from '../../helpers/scripts/program.ts';

const MARKETS = Number(process.env.MARKETS ?? 40);

/** Minute bars around the clock, up to `end`. A market can jump by 7 % once in 700 bars. */
function barsOf(count: number, seed: number, { jumps = false, end = Date.UTC(2026, 5, 11, 13) } = {}): ScriptBar[] {
  const calendar = calendarOf('UTC', '1m');
  let factor = 1;
  return generateBars(count, { seed, start: end - (count - 1) * 60_000 }).map(
    ({ time, open, high, low, close, volume }, i) => {
      if (jumps && i % 700 === 699) {
        factor *= i % 1400 === 699 ? 1.07 : 1 / 1.07;
      }
      return scriptBar(
        time,
        open * factor,
        high * factor,
        low * factor,
        close * factor,
        volume!,
        true,
        calendar(time, i ? time - 60_000 : NaN),
      );
    },
  );
}
const run = (program: RunnableProgram, bars: readonly ScriptBar[]) => (from: number) =>
  walk(program, bars, { inputs: {}, market }, FIRST, undefined, from);
const ask = (program: RunnableProgram, bars: readonly ScriptBar[]) =>
  reach(run(program, bars), bars, usesOf(String(program)), { complete: false, last: false, warmup: null });
const valuesOf = (walked: Walked) => {
  if ('problem' in walked) {
    throw new Error(walked.problem.text);
  }
  return lineOf(walked);
};

/** How many markets show a value from `hidden` on that is not that of a run over all bars. */
function wrongOf(program: RunnableProgram, jumps: boolean, isHidden = true): { wrong: number; shown: number } {
  let [wrong, shown] = [0, 0];
  for (let seed = 1; seed <= MARKETS; seed++) {
    const all = barsOf(11_000, seed, { jumps });
    const truth = valuesOf(run(program, all)(0)).subarray(6000);
    const found = ask(program, all.slice(6000));
    if (!('warmup' in found)) {
      continue;
    }
    shown++;
    const values = lineOf(found);
    const largest = largestOf(values);
    if (values.some((value, i) => i >= (isHidden ? found.warmup : 0) && differs(value, truth[i]!, largest))) {
      wrong++;
    }
  }
  return { wrong, shown };
}

for (const [name, program] of Object.entries(MEMORY_SCRIPTS)) {
  test(`${name}: every value that is shown is that of a run with 6,000 bars more`, () => {
    for (const jumps of [false, true]) {
      const { wrong, shown } = wrongOf(program, jumps);
      expect(wrong).toBe(0);
      expect(shown).toBeGreaterThan(MARKETS / 2);
    }
  });
}

test('and without hiding the first bars most markets would show a wrong one', () => {
  expect(wrongOf(MEMORY_SCRIPTS['an average by hand'], false, false).wrong).toBeGreaterThan(MARKETS / 2);
});

test('ups minus downs is another number with each first bar: always more', () => {
  for (let seed = 1; seed <= MARKETS; seed++) {
    expect(ask(UPS_MINUS_DOWNS, barsOf(5000, seed))).toEqual({ more: 10_000 });
  }
});

test('two charts that have loaded from different bars show the same numbers', () => {
  const program = MEMORY_SCRIPTS['an average by hand'];
  const all = barsOf(5700, 3);
  const [one, two] = [ask(program, all.slice(700)), ask(program, all)];
  if (!('warmup' in one && 'warmup' in two)) {
    throw new Error('no values');
  }
  for (let i = Math.max(one.warmup, two.warmup); i < 5000; i++) {
    expect(lineOf(one)[i]).toBeCloseTo(lineOf(two)[700 + i]!, 2);
  }
});

test('the high of yesterday in a market that never closes, at each second hour: the whole day, never the part that was loaded', () => {
  for (let hour = 0; hour < 24; hour += 2) {
    const all = barsOf(12_000, 5, { end: Date.UTC(2026, 5, 11, hour, 7) });
    const truth = valuesOf(run(HIGH_OF_YESTERDAY, all)(0));
    const found = ask(HIGH_OF_YESTERDAY, all.slice(-6000));
    if (!('warmup' in found)) {
      throw new Error(`no values at ${hour}`);
    }
    expect([...lineOf(found).slice(found.warmup)], `at ${hour}`).toEqual([...truth.slice(6000 + found.warmup)]);
  }
});
