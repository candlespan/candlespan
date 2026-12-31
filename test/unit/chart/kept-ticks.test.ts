import { expect, test } from 'vitest';
import { BarSnapshot } from '../../../src/bar-snapshot.ts';
import { resolveConfig } from '../../../src/chart/config.ts';
import { LabelSpacing, layoutFrame, type LayoutInput } from '../../../src/chart/frame-layout.ts';
import { KeptTicks } from '../../../src/chart/kept-ticks.ts';
import { LINEAR, PRICES } from '../../../src/scale/scale-in-use.ts';
import type { Bar, Interval } from '../../../src/types.ts';
import { bar } from '../../helpers/bars.ts';
import { numbers } from '../../helpers/numbers.ts';

const input: LayoutInput = {
  size: { width: 800, height: 500 },
  bars: [],
  view: { barWidth: 8, rightOffset: 5 },
  manualRange: null,
  held: null,
  chosen: LINEAR,
  picked: null,
  symbolName: 'AAPL',
  before: PRICES,
  panes: [{ layers: [] }],
  tickSize: 0.01,
  interval: '1m',
  timezone: 'UTC',
  language: { locale: 'en-US' },
  config: resolveConfig({}),
};
const ticksOf = (given: LayoutInput, kept?: KeptTicks) =>
  layoutFrame(given, (text) => text.length * 7, new LabelSpacing(), kept).timeTicks;

/** A view of a hundred places, of `length`. Returns how often its labels were made. */
function asked() {
  const kept = new KeptTicks();
  let made = 0;
  const make = (from: number, to: number) => (
    made++,
    Array.from({ length: to - from + 1 }, (_, i) => ({ index: from + i, label: '' }))
  );
  const at = (from: number, ...reason: unknown[]) =>
    kept.between(from, from + 99, 1000, make, ...reason).map(({ index }) => index);
  return { at, made: () => made };
}

test('labels are made again only at the end of those that are there', () => {
  const { at, made } = asked();
  for (let from = 500; from <= 600; from++) {
    expect([at(from)[0], at(from).at(-1)]).toEqual([from, from + 99]);
  }
  for (let from = 600; from >= 400; from--) {
    at(from);
  }
  expect(made()).toBe(1);
  expect(at(399)[0]).toBe(399);
  expect(made()).toBe(2);
  // There is nothing beyond both ends of the data.
  at(0);
  at(0);
  expect(made()).toBe(3);
  at(900);
  at(900);
  expect(made()).toBe(4);
});

test('labels are made again for another reason, also when there is one more or one less', () => {
  const { at, made } = asked();
  for (const reason of [['1m', 1], ['1m', 2], ['1m', 2, 3], ['1m', 2], []]) {
    const before = made();
    at(500, ...reason);
    at(500, ...reason);
    expect(made() - before).toBe(1);
  }
});

test('a chart that keeps its labels has the same ones as a new chart in every frame', () => {
  const whole = numbers(5);
  const below = (count: number) => whole(0, count - 1);
  const intervals: readonly [Interval, number][] = [
    ['1m', 60_000],
    ['15m', 900_000],
    ['1h', 3_600_000],
    ['1D', 86_400_000],
  ];
  let kinds = 0;
  for (let chart = 0; chart < 24; chart++) {
    const kept = new KeptTicks();
    let [interval, step] = intervals[chart % 4]!;
    // Some have holes, as at night and over a weekend.
    const gap = () => step * (chart % 2 && !below(20) ? 2 + below(90) : 1);
    const start = Math.floor(Date.UTC(2026, 9, 20) / step) * step;
    let bars: readonly Bar[] = [bar(start)];
    const older = (count: number) => {
      for (let i = 0; i < count; i++) {
        bars = [bar(bars[0]!.time - gap()), ...bars];
      }
    };
    older(600);
    let timezone = 'UTC';
    let view = { barWidth: 8, rightOffset: 5 };
    let late = 0;
    const future = (index: number) => bars.at(-1)!.time + (index - bars.length + 1) * step + late;
    const panes = chart % 3 ? input.panes : [{ layers: [{ draw() {}, future }] }];
    for (let frame = 0; frame < 120; frame++) {
      const kind = below(20);
      kinds |= 1 << kind;
      if (kind === 0) {
        older(1 + below(40));
      } else if (kind === 1) {
        bars = [...bars, bar(bars.at(-1)!.time + gap())];
      } else if (kind === 2) {
        view = { ...view, barWidth: [0.6, 2, 8, 30][below(4)]! };
      } else if (kind === 3) {
        timezone = ['UTC', 'America/New_York', 'Asia/Kolkata'][below(3)]!;
      } else if (kind === 4) {
        late = below(5) * step;
      } else if (kind === 5) {
        [interval, step] = intervals[below(4)]!;
      } else if (kind < 9) {
        bars = [...bars.slice(0, -1), bar(bars.at(-1)!.time, 10 + below(9))];
      } else {
        view = { ...view, rightOffset: Math.max(-bars.length + 5, Math.min(40, view.rightOffset + below(61) - 30)) };
      }
      const given = { ...input, bars, view, interval, timezone, panes };
      expect(ticksOf(given, kept), `chart ${chart}, frame ${frame}`).toEqual(ticksOf(given));
    }
  }
  expect(kinds).toBe(2 ** 20 - 1);
});

test('a new price and a move read only a few of the loaded bars', () => {
  let reads = 0;
  const counted = (time: number, price: number): Bar => {
    const { high, ...rest } = bar(time, price);
    return {
      ...rest,
      get time() {
        return (reads++, time);
      },
      get high() {
        return (reads++, high);
      },
    };
  };
  const kept = new KeptTicks();
  const snapshot = new BarSnapshot();
  const bars = Array.from({ length: 20_000 }, (_, i) => counted(i * 60_000, 95));
  const at = (rightOffset: number) => {
    reads = 0;
    ticksOf({ ...input, bars: snapshot.read(bars), view: { barWidth: 8, rightOffset } }, kept);
    return reads;
  };
  expect(at(0)).toBeGreaterThan(20_000);
  bars[19_999] = counted(19_999 * 60_000, 96);
  snapshot.invalidate(19_999);
  expect(at(0)).toBeLessThan(300);
  expect(at(-10)).toBeLessThan(300);
});

test('another history of the same length that ends at the same time has labels of its own', () => {
  const kept = new KeptTicks();
  const end = Date.UTC(2026, 9, 20);
  const every = (minutes: number) => Array.from({ length: 200 }, (_, i) => bar(end - (199 - i) * minutes * 60_000));
  for (const minutes of [1, 7, 1]) {
    const given = { ...input, bars: every(minutes) };
    expect(ticksOf(given, kept)).toEqual(ticksOf(given));
  }
});
