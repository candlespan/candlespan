// The whole module with a study that answers later, against a chart of its own that knows which number is right, and until when.
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import type { ActiveIndicator, IndicatorsApi } from '../../../src/indicators.ts';
import type { LaterRequest } from '../../../src/indicators/later.ts';
import { sameJson } from '../../../src/json.ts';
import type { Bar, Interval, SymbolInfo } from '../../../src/types.ts';
import { bar } from '../../helpers/bars.ts';
import { fakeLater, windowSum, type FakeCall } from '../../helpers/fake-later.ts';
import { element } from '../../helpers/fake-module.ts';
import { IndicatorChart, indicators } from '../../helpers/indicator-chart.ts';
import { numbers } from '../../helpers/numbers.ts';

const SEEDS = 100;
const STEPS = 120;
const MINUTE = 60_000;
/** Milliseconds from which on a value has to look late, and from which on it has to be gone. */
const [LATE, GONE] = [250, 1000];

const often = <const T>(times: number, kind: T) => Array<T>(times).fill(kind);
const KINDS = [
  ...often(8, 'time'),
  ...often(8, 'price'),
  ...often(3, 'new bar'),
  ...often(12, 'answer'),
  'closed',
  'corrected bar',
  'older bars',
  'complete',
  'symbol',
  'interval',
  'length',
  'color',
  'second row',
  'removed',
  'legend',
  'press',
  'press',
  'press',
  'second answer',
  'failure',
  'broken answer',
] as const;
type Kind = (typeof KINDS)[number];
type Frame = ReturnType<IndicatorChart['frame']>;

// The same id, so only the tick size tells the second one.
const SYMBOLS = [0.01, 0.05].map((tickSize): SymbolInfo => ({
  id: 'AAPL',
  name: 'Apple',
  tickSize,
  timezone: 'UTC',
  intervals: ['1D', '1h'],
}));

const flaws = { wrong: [] as string[], old: [] as string[], foreign: [] as string[], lost: [] as string[] };
const seen = {
  now: 0,
  late: 0,
  texts: 0,
  steps: Object.fromEntries(KINDS.map((kind) => [kind, 0])) as Record<Kind, number>,
};

/** Added to every value of a run, so a value tells what it was made for. */
const markOf = (symbol: SymbolInfo, interval: string, length: number) =>
  (length * 4 + SYMBOLS.findIndex(({ tickSize }) => tickSize === symbol.tickSize) * 2 + Number(interval === '1h')) *
  10_000;

function valuesOf({ bars, known, symbol, interval, inputs }: Omit<LaterRequest, 'complete'>) {
  const answer = windowSum({ bars, known, inputs }) as unknown as { values: { value: number[] } };
  const mark = markOf(symbol, interval, inputs.length as number);
  return { ...answer, values: { value: answer.values.value.map((value) => value + mark) } };
}

/** Promises settle, and the fake time stands still. */
const settled = () => new Promise((resolve) => setImmediate(resolve));

async function play(seed: number): Promise<void> {
  const pick = numbers(seed);
  const runs = pick(0, 1) ? 'price' : 'close';
  const { study, calls } = fakeLater({ runs });
  const answered = new Set<FakeCall>();
  let saved: readonly ActiveIndicator[] | undefined;
  // The first is known to nobody, and the last does not fit. Both wait, and stay in the list.
  const initial = [{ id: 'gone', inputs: { length: 8 } }, { id: 'flow' }, { id: 'flow', inputs: { length: 9999 } }];
  const chart = new IndicatorChart(
    indicators({ available: [study], initial, onChange: (active) => void (saved = active) }),
  );
  const api = chart.fake.host.apis.indicators as IndicatorsApi;
  const entries = api.active.map(({ key }, i) => ({ key, length: [8, 3, 9999][i]! }));
  const waiting = [entries[0]!, entries[2]!];
  const rows = () => entries.filter((entry) => !waiting.includes(entry));

  const newBar = (time: number): Bar => ({ ...bar(time, pick(10, 99)), volume: pick(0, 900) });
  const corrected = (bar: Bar): Bar =>
    pick(0, 1) ? { ...bar, volume: pick(0, 900) } : { ...bar, close: pick(10, 99) };
  let bars: readonly Bar[] = Array.from({ length: pick(2, 12) }, (_, i) => newBar(i * MINUTE));
  let complete = false;
  let symbol = SYMBOLS[0]!;
  let interval: Interval = '1D';
  let legend = true;
  /** The bars that the study is about now. */
  const about = () => {
    if (runs === 'price' || bars.at(-1)!.closed) {
      return bars;
    }
    return [...bars.slice(0, -2), { ...bars.at(-2)!, closed: true }];
  };
  /** What the newest of them was, and until when. */
  let before: { bar: Bar; until: number }[] = [];

  /** Compares what is painted, with the legend at bar `at`, to what is right now. */
  const check = (panes: Frame, at: number, where: string) => {
    const sent = about();
    const now = performance.now();
    panes.slice(1).forEach(({ layers: [layer] }, row) => {
      const inputs = { length: rows()[row]!.length };
      const isHidden = (i: number) => !complete && i < inputs.length - 1;
      const right = valuesOf({ bars: sent, symbol, interval, inputs }).values.value;
      /** How old it is if it was right for the newest bar of a moment ago, which is bar `i`. Infinity: never. */
      const ageOf = (value: number, i?: number) => {
        const ages = before.map(({ bar, until }) => {
          const place = sent.findIndex(({ time }) => time === bar.time);
          if (place < 0 || (i ?? place) !== place || isHidden(place)) {
            return Infinity;
          }
          const then = valuesOf({ bars: [...sent.slice(0, place), bar], known: place, symbol, interval, inputs });
          return value === then.values.value[0] ? now - until : Infinity;
        });
        return Math.min(Infinity, ...ages);
      };
      const judge = (value: number, age: number, what: string) => {
        const says = `${where}, row ${row}, ${what}: ${value}`;
        if (age >= GONE && age < Infinity) {
          flaws.old.push(says);
        }
        if (age < Infinity) {
          return void (age ? seen.late++ : seen.now++);
        }
        const isForeign = Math.floor(value / 10_000) * 10_000 !== markOf(symbol, interval, inputs.length);
        flaws[isForeign ? 'foreign' : 'wrong'].push(says);
      };
      layer!.lines[0]?.values.forEach((value, i) => {
        if (!Number.isNaN(value)) {
          judge(value, value === right[i] && !isHidden(i) ? 0 : ageOf(value, i), `bar ${i}`);
        }
      });

      const text = layer!.texts?.[0] ?? '–';
      if (text === '–') {
        return;
      }
      seen.texts++;
      const value = Number(text.slice(1));
      // With runs: 'close' the row at the newest bar has the value of the last close.
      const isClose = runs === 'close' && at === bars.length - 1;
      const place = isClose ? sent.length - 1 : at;
      const age = value === right[place] && !isHidden(place) ? 0 : ageOf(value, isClose ? undefined : at);
      judge(value, age, `the row at bar ${at}`);
      const { values, note } = layer!.row!;
      if (age < Infinity && age >= LATE && (!values[0]!.late || note?.text.includes('last close'))) {
        flaws.old.push(`${where}, row ${row}: ${text} is ${age} ms old and does not say so`);
      }
    });
  };

  let painted!: { panes: Frame; at: number; redraws: number };
  const paint = (where: string) => {
    const at = pick(0, 2) ? bars.length - 1 : pick(0, bars.length - 1);
    painted = { panes: chart.frame({ bars, complete, symbol, interval, at }), at, redraws: chart.fake.redraws };
    check(painted.panes, at, where);
  };
  const press = () => {
    const buttons = painted.panes.flatMap(({ layers }) => layers.flatMap(({ row }) => row?.actions ?? []));
    const again = buttons.filter(({ icon }) => icon === 'again');
    if (again.length) {
      again[pick(0, again.length - 1)]!.run(element('button'));
    }
    return again.length > 0;
  };
  /** Of the last ones, because most of the others were given up long ago. */
  const callOf = (isAnswered: boolean) => {
    const few = calls.filter((call) => answered.has(call) === isAnswered).slice(-5);
    const call = few[pick(0, Math.max(0, few.length - 1))];
    if (call) {
      answered.add(call);
    }
    return call;
  };
  const answer = (call: FakeCall | undefined) =>
    call?.answer(valuesOf(pick(0, 1) ? call.request : { ...call.request, known: 0 }));

  /** False: there was nothing to do it with. */
  const act = (kind: Kind): unknown => {
    const last = bars.at(-1)!;
    const row = rows()[pick(0, rows().length - 1)]!;
    const item = api.active.find(({ key }) => key === row.key)!;
    switch (kind) {
      case 'time':
        return vi.advanceTimersByTime(pick(0, 1500));
      case 'price':
        return void (bars = [...bars.slice(0, -1), corrected(last)]);
      case 'new bar':
        return void (bars = [...bars, newBar(last.time + MINUTE)]);
      case 'closed':
        return void (bars = [...bars.slice(0, -1), { ...last, closed: true }]);
      case 'corrected bar': {
        const at = pick(0, bars.length - 2);
        return void (bars = bars.map((bar, i) => (i === at ? corrected(bar) : bar)));
      }
      case 'older bars': {
        const count = pick(1, 6);
        return void (bars = [
          ...Array.from({ length: count }, (_, i) => newBar(bars[0]!.time - (count - i) * MINUTE)),
          ...bars,
        ]);
      }
      case 'complete':
        return void (complete = !complete);
      case 'symbol':
        symbol = SYMBOLS.find((each) => each !== symbol)!;
        // Without this it is the same symbol that has another tick size since.
        return void (pick(0, 1) && chart.fake.update({ symbol: `${symbol.tickSize}` }));
      case 'interval':
        interval = interval === '1D' ? '1h' : '1D';
        return void chart.fake.update({ interval });
      case 'length':
        row.length = pick(1, 6);
        return api.change(item, { inputs: { length: row.length } });
      case 'color':
        return api.change(item, { inputs: { color: `#${pick(100_000, 999_999)}` } });
      case 'second row': {
        if (rows().length > 2) {
          return false;
        }
        const length = pick(1, 6);
        return entries.push({ key: api.add({ id: 'flow', inputs: { length } }).key, length });
      }
      case 'removed':
        if (rows().length < 2) {
          return false;
        }
        entries.splice(entries.indexOf(row), 1);
        return api.remove(item);
      case 'legend':
        return api.update({ legend: (legend = !legend) });
      case 'press':
        return press();
      case 'answer':
      case 'second answer': {
        const call = callOf(kind === 'second answer');
        answer(call);
        return !!call;
      }
      case 'failure':
      case 'broken answer': {
        const call = callOf(false);
        if (kind === 'failure') {
          call?.fail(new Error('down'));
        } else {
          call?.answer({ type: 'values', values: { value: [1] }, warmup: 0 });
        }
        return !!call;
      }
    }
  };

  paint(`seed ${seed}, at the start`);
  for (let step = 1; step <= STEPS; step++) {
    const now = performance.now();
    const newest = about().at(-1)!;
    before = [
      ...before.filter(({ bar, until }) => now - until <= 2 * GONE && !sameJson(bar, newest)),
      { bar: newest, until: now },
    ];
    const was = [bars, complete, symbol, interval];
    const kind = KINDS[pick(0, KINDS.length - 1)]!;
    if (act(kind) !== false) {
      seen.steps[kind]++;
    }
    await settled();
    const where = `seed ${seed}, step ${step}, ${kind}`;
    // If nobody has asked for a frame, the one that is there still has to be right.
    const isAsked =
      [bars, complete, symbol, interval].some((each, i) => each !== was[i]) || chart.fake.redraws !== painted.redraws;
    if (!isAsked) {
      check(painted.panes, painted.at, `${where}, without a frame`);
    }
    paint(where);
    if (
      saved &&
      JSON.stringify(saved.map(({ key, inputs }) => [key, inputs?.length])) !==
        JSON.stringify(entries.map(({ key, length }) => [key, length]))
    ) {
      flaws.lost.push(`${where}: ${JSON.stringify(saved)}`);
    }
    vi.advanceTimersByTime(0);
    await settled();
  }

  // Or a chart that shows nothing would do.
  for (let i = 0; i < 12; i++) {
    for (const call of calls.filter((call) => !answered.has(call))) {
      answered.add(call);
      answer(call);
    }
    await settled();
    paint(`seed ${seed}, at the end`);
    press();
    vi.advanceTimersByTime(i === 10 ? 3000 : 0);
    await settled();
  }
  painted.panes.slice(1).forEach(({ layers: [layer] }, row) => {
    const { length } = rows()[row]!;
    const right = valuesOf({ bars: about(), symbol, interval, inputs: { length } }).values.value;
    const drawn = layer!.lines[0]?.values ?? [];
    if (right.some((value, i) => (complete || i >= length - 1) && drawn[i] !== value)) {
      flaws.wrong.push(`seed ${seed}, at the end, row ${row}: not all values are there`);
    }
  });
  chart.fake.host.set([]);
}

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
  for (let seed = 1; seed <= SEEDS; seed++) {
    await play(seed);
  }
});

afterAll(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test('whatever comes in whatever order, a value at a closed bar is that of a fresh run', () => {
  expect(flaws.wrong.slice(0, 5)).toEqual([]);
  expect(seen.now).toBeGreaterThan(100_000);
});

test('no number is older than 1 s, and none older than 250 ms looks as if it were in time', () => {
  expect(flaws.old.slice(0, 5)).toEqual([]);
  expect(seen.late).toBeGreaterThan(500);
  expect(seen.texts).toBeGreaterThan(3000);
});

test('no value of another symbol, interval or length is ever read', () => {
  expect(flaws.foreign.slice(0, 5)).toEqual([]);
});

test('after every step the list that onChange gave last has every entry that nobody removed', () => {
  expect(flaws.lost.slice(0, 5)).toEqual([]);
});

test('every kind of step was there 50 times', () => {
  expect(Object.entries(seen.steps).filter(([, times]) => times < 50)).toEqual([]);
});
