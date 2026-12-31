// How many bars a script asks for, and what is remembered of it.
import { expect, test } from 'vitest';
import type { LaterRequest } from '../../../src/indicators/later.ts';
import { CrashNote } from '../../../src/scripts/crash-note.ts';
import { studyOf } from '../../../src/scripts/study.ts';
import type { Program, ScriptError, ScriptRequest } from '../../../src/scripts/types.ts';
import { generateBars } from '../../helpers/bars.ts';
import { stored } from '../../helpers/scripts/stored.ts';

const all = generateBars(61_000);
const symbol = { id: 'acme-1', name: 'ACME', tickSize: 0.01, timezone: 'UTC', intervals: [] };
const tooMuch = {
  type: 'problem',
  problem: { text: 'needs more history than this page allows' },
  again: 'change',
  line: null,
};

/** A study, and the requests that its runner got. */
function setup({ most = 50_000, history }: { most?: number; history?: 'all' } = {}) {
  const requests: ScriptRequest[] = [];
  const told: ScriptError[] = [];
  let answer: unknown;
  const { program, ...rest } = stored();
  const { history: _, ...without } = program!.definition;
  const definition = { ...without, ...(history && { history }) };
  const study = studyOf(
    { ...rest, program: { ...program, definition } as Program },
    { lag: 1000, bars: most, runs: 'price', blocked: false },
    {
      runner: { run: async (request) => (requests.push(request), answer), stop() {} },
      crashNote: new CrashNote(undefined, () => {}),
      isBlocked: () => false,
      tell: (error) => told.push(error),
    },
  );
  /** The newest `count` bars, or those that are given. The runner says that `warmup` of them are not certain, or `says`. */
  const ask = async (
    bars: number | LaterRequest['bars'],
    changes?: Partial<LaterRequest>,
    warmup = 0,
    says?: unknown,
  ) => {
    const shown = typeof bars === 'number' ? all.slice(-bars) : bars;
    const before = requests.length;
    const firstGiven =
      shown.length > most ? shown.length - Math.ceil((shown.length - most) / (most / 50)) * (most / 50) : shown.length;
    answer = says ?? {
      type: 'values',
      values: { quick: new Float64Array(firstGiven).fill(1), calm: new Float64Array(firstGiven).fill(2) },
      from: 0,
      warmup,
      definition: JSON.stringify({ name: 'Two averages', ...definition }),
    };
    const given = (await study.run(
      { bars: shown, inputs: { fast: 10, slow: 30 }, complete: false, symbol, interval: '1h', ...changes },
      new AbortController().signal,
    )) as unknown;
    return { given, request: requests[before] };
  };
  return { ask, requests, told };
}

test('1,000 bars: more, and no call. 1,000 that are all there is: a call that knows it', async () => {
  const { ask, requests } = setup();
  expect((await ask(1000)).given).toEqual({ type: 'more', bars: 5000 });
  expect(requests).toEqual([]);
  expect((await ask(1000, { complete: true })).request).toMatchObject({ complete: true });
  expect((await ask(5000)).request).toMatchObject({ complete: false });
});

test('history "all": as many as the page allows without a call, then a call. More than that: the text', async () => {
  const { ask, requests, told } = setup({ history: 'all' });
  expect((await ask(10_000)).given).toEqual({ type: 'more', bars: 50_000 });
  expect((await ask(50_000)).given).toEqual(tooMuch);
  expect((await ask(50_001, { complete: true })).given).toEqual(tooMuch);
  expect(requests).toEqual([]);
  expect((await ask(50_000, { complete: true })).request).toMatchObject({ complete: true });
  // The page says it, and it is no mistake of the script.
  expect(told).toEqual([]);
});

test('what was measured goes with the next request, until the inputs, the symbol, the first bar or a press', async () => {
  const { ask } = setup();
  const { given, request } = await ask(6000, {}, 300);
  expect(request).not.toHaveProperty('warmup');
  expect(given).toMatchObject({ type: 'values', warmup: 300 });
  expect((await ask(6000, {}, 300)).request!.warmup).toBe(300);
  const other: [bars: number, changes: Partial<LaterRequest>][] = [
    [6000, { inputs: { fast: 11, slow: 30 } }],
    [6000, { symbol: { ...symbol, id: 'other' } }],
    [6000, { interval: '1m' }],
    [6000, { pressed: true }],
    [7000, {}],
  ];
  for (const [bars, changes] of other) {
    expect((await ask(bars, changes, 300)).request, JSON.stringify(changes)).not.toHaveProperty('warmup');
  }
});

test('with twice as many bars from the same first one it is measured again', async () => {
  const { ask } = setup();
  await ask(all.slice(0, 5000), {}, 300);
  expect((await ask(all.slice(0, 9999), {}, 300)).request!.warmup).toBe(300);
  expect((await ask(all.slice(0, 10_000), {}, 300)).request).not.toHaveProperty('warmup');
});

test('the runner wants more than the page allows: as much as that. With so many bars: the text', async () => {
  const { ask } = setup();
  expect((await ask(20_000, {}, 0, { type: 'more', bars: 60_000 })).given).toEqual({ type: 'more', bars: 50_000 });
  expect((await ask(50_000, {}, 0, { type: 'more', bars: 60_000 })).given).toEqual(tooMuch);
});

test('60,000 bars: the runner gets the newest 50,000, and the lists come back in their places', async () => {
  const { ask } = setup();
  const { given, request } = await ask(60_000, { complete: true, known: 59_000 }, 300);
  expect(request).toMatchObject({ complete: false, last: true, known: 0 });
  expect(request!.bars).toHaveLength(50_000);
  expect(request!.bars.at(-1)).toBe(all.at(-1));
  const { values, warmup, from } = given as { values: Record<string, Float64Array>; warmup: number; from: number };
  expect({ warmup, from, length: values.quick!.length }).toEqual({ warmup: 10_300, from: 0, length: 60_000 });
  expect([values.quick![9999], values.quick![10_000], values.calm![59_999]]).toEqual([NaN, 1, 2]);
});

test('new bars do not move its first bar each time, so nothing is measured again', async () => {
  const { ask } = setup();
  const first = await ask(all.slice(0, 60_001), {}, 300);
  const next = await ask(all.slice(0, 60_900), {}, 300);
  expect(next.request!.bars[0]).toBe(first.request!.bars[0]);
  expect(next.request!.warmup).toBe(300);
});

test('a page that allows 5,000: 5,050 bars are a run over 4,950, and never "more"', async () => {
  const { ask } = setup({ most: 5000 });
  expect((await ask(5050)).request!.bars).toHaveLength(5000 - 50);
  expect((await ask(5050, {}, 0, { type: 'more', bars: 10_000 })).given).toEqual(tooMuch);
});
