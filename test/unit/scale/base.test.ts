import { expect, test } from 'vitest';
import { percentOf } from '../../../src/scale/relative.ts';
import type { Other } from '../../../src/scale/others.ts';
import { percent as rules, scaleWith } from '../../../src/scale/percent.ts';
import { PRICES, scaleInUse as inUse, type ScaleInUse } from '../../../src/scale/scale-in-use.ts';
import { bar } from '../../helpers/bars.ts';
import { other } from '../../helpers/other-prices.ts';

type Input = Parameters<typeof inUse>[0] & { others: readonly Other[] };

const scaleInUse = ({ others, ...input }: Input) => inUse({ ...input, chosen: scaleWith(input.chosen, others) });

const barsOf = (...closes: number[]) => closes.map((close, i) => bar(i, close));
const main = barsOf(100, 104, 108, 110, 115, 121);
const view = (from: number, to: number) => ({ from, to });
const input: Input = {
  chosen: { labels: rules },
  symbolName: 'MAIN',
  tickSize: 0.01,
  bars: main,
  visible: view(0, 5),
  picked: null,
  others: [],
  held: null,
};

const OLD = other('OLD', [10, 11, 12, 13, 14, 15]);
const NEW = other('NEW', [null, null, null, 50, 52, 55]);
const GONE = other('GONE', [5, 6, null, null, null, null]);

/** Where the percentages begin, and that of each symbol at its last price in view. A symbol without one is missing. */
function numbers(changes: Partial<Input>) {
  const all = { ...input, ...changes };
  const { labels, base, day, factors } = scaleInUse(all);
  const { from, to } = all.visible!;
  const since = (price: number) => (labels === 'percent' ? percentOf(price, base!.close).toFixed(2) : null);
  const of = (each: (typeof all.others)[number]) => {
    const prices = Array.from({ length: to - from + 1 }, (_, i) => each.price(from + i)).filter(
      (price) => price !== null,
    );
    const factor = factors.get(each.key);
    return factor === undefined ? [] : [[each.name, since(prices.at(-1)! * factor)]];
  };
  return {
    labels,
    base: base && [base.time, base.close],
    day,
    MAIN: since(all.bars[to]!.close),
    ...Object.fromEntries(all.others.flatMap(of)),
  };
}
const percent = { labels: 'percent', day: null };

test('nothing chosen, nothing compared: prices', () => {
  for (const picked of [null, 2, 'loading', 'missed'] as const) {
    for (const chosen of [{}, { labels: undefined }]) {
      expect(scaleInUse({ ...input, chosen, picked })).toEqual(PRICES);
    }
  }
});

test('with another symbol in the pane it is percent, whatever was chosen', () => {
  const wanted = (others: readonly Other[]) =>
    [{}, { labels: undefined }, { labels: rules }].map((chosen) => scaleWith(chosen, others).labels?.name);
  expect(wanted([])).toEqual([undefined, undefined, 'percent']);
  expect(wanted([OLD])).toEqual(['percent', 'percent', 'percent']);
});

test('percent begins with the first visible bar', () => {
  expect(numbers({})).toEqual({ ...percent, base: [0, 100], MAIN: '21.00' });
  expect(numbers({ visible: view(1, 5) })).toEqual({ ...percent, base: [1, 104], MAIN: '16.35' });
});

test('a second symbol makes percent of prices', () => {
  const chosen = { chosen: {}, others: [OLD] };
  expect(numbers(chosen)).toEqual({ ...percent, base: [0, 100], MAIN: '21.00', OLD: '50.00' });
  expect(scaleInUse({ ...input, ...chosen }).factors).toEqual(new Map([[OLD.key, 10]]));
});

test('a listing in the middle of the view moves the base once', () => {
  expect(numbers({ others: [NEW] })).toEqual({ ...percent, base: [3, 110], MAIN: '10.00', NEW: '10.00' });
  expect(scaleInUse({ ...input, others: [NEW] }).factors.get(NEW.key)).toBeCloseTo(2.2, 12);
  for (const others of [
    [NEW, OLD],
    [OLD, NEW],
  ]) {
    expect(numbers({ others })).toEqual({ ...percent, base: [3, 110], MAIN: '10.00', NEW: '10.00', OLD: '15.38' });
  }
});

test('older pages of it are missing: nobody waits', () => {
  const others = [other('NEW', [null, null, null, 50, 52, 55], false), OLD];
  expect(numbers({ others })).toEqual({ ...percent, base: [0, 100], MAIN: '21.00', OLD: '50.00' });
});

test('four pages arrive', () => {
  const at = (first: number) =>
    numbers({
      others: [
        other(
          'OLD',
          [10, 11, 12, 13, 14, 15].map((price, i) => (i < first ? null : price)),
          false,
        ),
      ],
    });
  const without = { ...percent, base: [0, 100], MAIN: '21.00' };
  expect([4, 3, 2, 1, 0].map(at)).toEqual([without, without, without, without, { ...without, OLD: '50.00' }]);
});

test('not listed yet in the whole view', () => {
  const others = [other('NEW', [null, null, null, null, null, null]), OLD];
  expect(numbers({ others })).toEqual({ ...percent, base: [0, 100], MAIN: '21.00', OLD: '50.00' });
});

test('one is gone before the other is listed', () => {
  expect(numbers({ others: [GONE, NEW] })).toEqual({ ...percent, base: [0, 100], MAIN: '21.00', GONE: '20.00' });
  expect(numbers({ others: [NEW, GONE] })).toEqual({ ...percent, base: [3, 110], MAIN: '10.00', NEW: '10.00' });
});

test('a picked day stays, wherever the view is', () => {
  for (const visible of [view(0, 5), view(3, 5)]) {
    expect(numbers({ picked: 1, visible, others: [OLD, NEW] })).toEqual({
      ...percent,
      base: [1, 104],
      MAIN: '16.35',
      OLD: '36.36',
    });
  }
});

test('picked, and gone before the view', () => {
  expect(numbers({ picked: 0, visible: view(3, 5), others: [GONE] })).toEqual({
    ...percent,
    base: [0, 100],
    MAIN: '21.00',
  });
});

test('the day is loading: prices', () => {
  expect(numbers({ picked: 'loading', others: [OLD] })).toEqual({
    labels: 'price',
    base: null,
    day: 'loading',
    MAIN: null,
  });
});

test('the day cannot be reached', () => {
  expect(numbers({ picked: 'missed', others: [OLD] })).toEqual({ ...numbers({ others: [OLD] }), day: 'missed' });
});

test('oil: a base of -36.98, and of 8.91 after it', () => {
  const at = (from: number, to: number) =>
    numbers({ bars: barsOf(20.11, 18.27, -36.98, 8.91, 13.64), visible: view(from, to) });
  expect(at(0, 4)).toEqual({ ...percent, base: [0, 20.11], MAIN: '-32.17' });
  expect(at(1, 2)).toEqual({ ...percent, base: [1, 18.27], MAIN: '-302.41' });
  expect(at(2, 4)).toEqual({ labels: 'price', base: [2, -36.98], day: null, MAIN: null });
  expect(at(3, 4)).toEqual({ ...percent, base: [3, 8.91], MAIN: '53.09' });
});

test('a base of 0, with another symbol', () => {
  const bars = barsOf(0, 5, 6, 7, 8);
  expect(numbers({ bars, visible: view(0, 4), others: [OLD] })).toEqual({
    labels: 'price',
    base: [0, 0],
    day: null,
    MAIN: null,
  });
});

test('only the other one was at or below 0', () => {
  const OIL = other('OIL', [20, 18.27, -36.98, 8.91, 13.64, 15]);
  const NONE = other('NONE', [1, 1, 0, 1, 1, 1]);
  expect(numbers({ visible: view(2, 5), others: [OIL, NONE, OLD] })).toEqual({
    ...percent,
    base: [2, 108],
    MAIN: '12.04',
    OLD: '25.00',
  });
});

test('no visible bar', () => {
  const scale: ScaleInUse = { ...PRICES, rules, labels: 'percent' };
  expect(scaleInUse({ ...input, visible: null, others: [OLD] })).toEqual({ ...scale, rules: expect.anything() });
  expect(scaleInUse({ ...input, visible: null, picked: 'loading' })).toEqual({ ...scale, day: 'loading' });
  expect(scaleInUse({ ...input, visible: null, picked: 1 })).toEqual(scale);
});

test('a price is asked for only at visible bars and at the base', () => {
  const asked = new Set<number>();
  const spy = { ...OLD, price: (index: number) => (asked.add(index), OLD.price(index)) };
  scaleInUse({ ...input, visible: view(2, 4), others: [spy, NEW] });
  scaleInUse({ ...input, visible: view(2, 4), others: [spy], picked: 0 });
  expect([...asked].sort()).toEqual([0, 2, 3]);
});
