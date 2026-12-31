import { expect, test, vi } from 'vitest';
import { defineChartType, type TypeLayer, type TypeSettings } from '../../../src/chart-types/define.ts';
import {
  levelLayer,
  readLevel,
  type ChangedPrices,
  type LevelAround,
  type TypeLevel,
} from '../../../src/chart-types/level.ts';
import type { Bar, Interval } from '../../../src/types.ts';
import { bar } from '../../helpers/bars.ts';

const DAY = 86_400_000;
const level: TypeLevel = { symbol: 'ACME', price: 100, lastBar: { time: 5 * DAY, interval: '1D', open: 98 } };
const days = Array.from({ length: 10 }, (_, i) => bar(i * DAY, 98));
const halved = days.map(({ time }) => bar(time, 49));
const minutes = [bar(9 * DAY, 49), bar(9 * DAY + 300_000, 49)];

/** A layer with this price. `make` counts how often the type was asked for one. */
function mount(
  around: Partial<LevelAround> = {},
  own: Partial<TypeLayer> = {},
  makeOwn = (_: TypeSettings): TypeLayer => ({ draw() {}, ...own }),
) {
  const make = vi.fn(makeOwn);
  const type = defineChartType({ id: 'baseline', name: 'Baseline', level: true, layer: make });
  const text: LevelAround['text'] = (english, values = {}) =>
    english.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name]));
  const layer = levelLayer(
    type,
    { color: undefined, lineWidth: 2, level: null },
    {
      level: () => level,
      changed: {},
      isNew: () => false,
      text,
      symbol: () => 'ACME',
      format: (price) => price.toFixed(2),
      open: undefined,
      ...around,
    },
  );
  const update = (bars: readonly Bar[], interval: Interval = '1D', changedFrom?: number) =>
    layer.update!({
      bars,
      interval,
      complete: false,
      waited: 0,
      changedFrom,
      symbol: { id: '1', name: 'Acme Inc.', tickSize: 0.01, timezone: 'UTC', intervals: [] },
    });
  const row = () => {
    const now = layer.legend!(0);
    return (
      now &&
      `${now.always ? '!' : ''}${[now.label, ...now.values.map(({ text }) => text)].join(' ')}${now.note ? ` | ${now.note.text}` : ''}`
    );
  };
  return { make, layer, update, row, asked: () => make.mock.calls.map(([settings]) => settings.level) };
}

test('the price of this symbol: the type gets it, and is asked again only when it changes', () => {
  const { update, row, asked } = mount();
  for (let i = 0; i < 50; i++) {
    update(days);
  }
  expect([row(), asked()]).toEqual(['Baseline 100.00', [null, 100]]);
});

test('another price: the same layer goes on with it', () => {
  let now = level;
  const { layer, update, row, asked } = mount({ level: () => now });
  update(days);
  now = { ...level, price: 101 };
  layer.range!(0, 9);
  expect([row(), asked()]).toEqual(['Baseline 101.00', [null, 100, 101]]);
});

test('a new layer of the type hears that all bars are new to it, and the next time what has changed', () => {
  let now = level;
  const told: [level: number | null, changedFrom: number | undefined][] = [];
  const make = ({ level = null }: TypeSettings): TypeLayer => ({
    update: ({ changedFrom }) => void told.push([level, changedFrom]),
    draw() {},
  });
  const { layer, update } = mount({ level: () => now }, {}, make);
  update(days, '1D', 0);
  update(days, '1D', 9);
  now = { ...level, price: 101 };
  layer.range!(0, 9);
  update(days, '1D', 9);
  now = { ...level, price: 102 };
  update(days, '1D', 9);
  expect(told).toEqual([
    [100, 0],
    [100, 9],
    [101, 0],
    [101, 9],
    [102, 0],
  ]);
});

test('none, or one of another symbol: the row says for whom one is missing', () => {
  for (const each of [undefined, { ...level, symbol: 'BTC' }]) {
    const { update, row, asked } = mount({ level: () => each });
    expect(row()).toBeNull();
    update(days);
    expect([row(), asked()]).toEqual(['!Baseline: no price for Acme Inc.', [null]]);
  }
});

test('after a split it does not count, also where the bar of then is not loaded, until the prices are those of then again', () => {
  const changed: ChangedPrices = {};
  const { update, row, asked } = mount({ changed });
  update(days);
  update(halved);
  expect(row()).toBe('!Baseline: prices have changed');
  update(minutes, '5m');
  expect([row(), asked()]).toEqual(['!Baseline: prices have changed', [null, 100, null]]);
  // Another layer of the same chart, after another color for example.
  const next = mount({ changed });
  next.update(minutes, '5m');
  expect(next.row()).toBe('!Baseline: prices have changed');
  next.update(days);
  expect(next.row()).toBe('Baseline 100.00');
});

test('what cannot be checked counts, and says so', () => {
  const later = mount();
  later.update(minutes, '5m');
  expect([later.row(), later.asked()]).toEqual(['Baseline 100.00 | Not checked for changed prices', [null, 100]]);
  const without = { symbol: 'ACME', price: 100 };
  for (const isNew of [true, false]) {
    const { update, row } = mount({ level: () => without, isNew: () => isNew });
    update(days);
    expect(row()).toBe(isNew ? 'Baseline 100.00' : 'Baseline 100.00 | Not checked for changed prices');
  }
});

test('the row has our button first, and then what the type of a page adds', () => {
  const [open, run] = [vi.fn(), vi.fn()];
  const own = {
    label: 'Not used',
    values: [{ text: '+5', color: 'red' }],
    actions: [{ icon: 'again' as const, label: 'Again', run }],
  };
  const { layer, update } = mount({ open }, { legend: () => own });
  update(days);
  const { values, actions } = layer.legend!(0)!;
  expect([values.map(({ text }) => text), actions!.map(({ label }) => label)]).toEqual([
    ['100.00', '+5'],
    ['Price of Baseline', 'Again'],
  ]);
  actions![0]!.run({} as HTMLElement);
  expect([open.mock.calls.length, run.mock.calls.length]).toEqual([1, 0]);
});

test('a saved one that is broken', () => {
  expect(readLevel(JSON.parse(JSON.stringify({ ...level, x: 1 })))).toEqual(level);
  const wrong = [
    null,
    100,
    { ...level, symbol: 5 },
    { ...level, price: '100' },
    { ...level, price: NaN },
    { ...level, lastBar: null },
    { ...level, lastBar: { ...level.lastBar, time: 'x' } },
    { ...level, lastBar: { ...level.lastBar, time: 1.79e18 } },
    { ...level, lastBar: { ...level.lastBar, open: null } },
    { ...level, lastBar: { ...level.lastBar, interval: '7x' } },
  ];
  for (const each of wrong) {
    expect(() => readLevel(each)).toThrow();
  }
});

test('a type that has no range and one that asks for older bars', () => {
  const plain = mount();
  plain.update(days);
  expect([plain.layer.range!(0, 9), plain.layer.history]).toEqual([null, undefined]);
  const own = mount({}, { range: () => ({ min: 1, max: 2 }), history: 7 });
  own.update(days);
  expect([own.layer.range!(0, 9), own.layer.history]).toEqual([{ min: 1, max: 2 }, 7]);
});

test('the bar that it compares with stays loaded', () => {
  const { layer, update } = mount();
  expect(layer.needsBefore!(9 * DAY)).toBe(false);
  update(days);
  expect([5, 6].map((day) => layer.needsBefore!(day * DAY))).toEqual([false, true]);
});
