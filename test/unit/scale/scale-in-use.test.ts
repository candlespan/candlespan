import { describe, expect, test } from 'vitest';
import { PriceAxis } from '../../../src/scale/price-axis.ts';
import { percentOf } from '../../../src/scale/relative.ts';
import { index100 } from '../../../src/scale/index-100.ts';
import { percent, scaleWith } from '../../../src/scale/percent.ts';
import { LINEAR, PRICES, scaleInUse, type ScaleInUse } from '../../../src/scale/scale-in-use.ts';
import { logarithm } from '../../../src/scales/logarithm.ts';
import { bar } from '../../helpers/bars.ts';
import { other } from '../../helpers/other-prices.ts';

// Oil in April 2020. Only the third one is at or below 0.
const bars = [20.11, 18.27, -36.98, 8.91, 13.64].map((close, i) => bar(i, close));
const input = {
  chosen: { logarithm },
  symbolName: 'WTI',
  tickSize: 0.01,
  bars,
  visible: { from: 0, to: 4 },
  picked: null,
  held: null,
};
const chosen: ScaleInUse = { ...PRICES, logarithm };
const forOil: ScaleInUse = { ...PRICES, linearFor: 'WTI' };

test('a low at or below 0 in view: linear, and for whom', () => {
  expect(scaleInUse(input)).toEqual(forOil);
  for (const low of [0, -1]) {
    expect(scaleInUse({ ...input, bars: [bar(0, 20), { ...bar(1, 5), low }], visible: { from: 0, to: 1 } })).toEqual(
      forOil,
    );
  }
  // The first and the last visible bar count too.
  expect(scaleInUse({ ...input, visible: { from: 2, to: 4 } })).toEqual(forOil);
  expect(scaleInUse({ ...input, visible: { from: 0, to: 2 } })).toEqual(forOil);
});

test('a low that is below every logarithmic range counts the same', () => {
  const at = (low: number, tickSize = 0.01) =>
    scaleInUse({ ...input, tickSize, bars: [bar(0, 20), { ...bar(1, 5), low }], visible: { from: 0, to: 1 } });
  expect([at(0.004), at(0.00509), at(0.0051), at(0.004, 0.001)]).toEqual([forOil, forOil, chosen, chosen]);
});

test('it is out of view: the logarithm again', () => {
  expect(scaleInUse({ ...input, visible: { from: 3, to: 4 } })).toEqual(chosen);
  expect(scaleInUse({ ...input, visible: { from: 0, to: 1 } })).toEqual(chosen);
});

test('nothing chosen: linear without a reason, whatever the prices are', () => {
  expect(scaleInUse({ ...input, chosen: LINEAR })).toEqual(PRICES);
});

test('an index stays one next to other symbols and without them, and a price becomes percent', () => {
  const others = [other('SPX', [10, 11, 12, 13, 14])];
  const near = { ...input, visible: { from: 0, to: 1 } };
  const labelsOf = (labels?: typeof percent) =>
    [[], others, []].map((each) => scaleInUse({ ...near, chosen: scaleWith({ labels }, each) }).labels);
  expect([labelsOf(index100), labelsOf()]).toEqual([
    ['index', 'index', 'index'],
    ['price', 'percent', 'price'],
  ]);
  // It counts from the same bar, with the same factors.
  const [index, same] = [index100, percent].map((labels) =>
    scaleInUse({ ...near, chosen: scaleWith({ labels }, others) }),
  );
  expect([index!.base, index!.factors]).toEqual([same!.base, same!.factors]);
});

test('no visible bar: as chosen', () => {
  expect(scaleInUse({ ...input, visible: null })).toEqual(chosen);
  expect(scaleInUse({ ...input, visible: null, chosen: LINEAR })).toEqual(PRICES);
});

describe('a drag', () => {
  const range = { min: 5, max: 25 };

  test('that began on a logarithm keeps it', () => {
    const held = { axis: new PriceAxis(range, 200, logarithm), before: chosen };
    for (const now of [input, { ...input, chosen: LINEAR }]) {
      expect(scaleInUse({ ...now, held })).toEqual(chosen);
    }
    // It would say "Linear" next to a logarithm.
    expect(scaleInUse({ ...input, held: { ...held, before: forOil } })).toEqual(chosen);
  });

  test('that began on a linear axis keeps it, with its reason', () => {
    const axis = new PriceAxis(range, 200);
    const out = { ...input, visible: { from: 3, to: 4 } };
    expect(scaleInUse({ ...out, held: { axis, before: forOil } })).toEqual(forOil);
    expect(scaleInUse({ ...input, held: { axis, before: PRICES } })).toEqual(PRICES);
    // What is not chosen any more needs no reason.
    expect(scaleInUse({ ...input, chosen: LINEAR, held: { axis, before: forOil } })).toEqual(PRICES);
  });

  test('keeps base, labels, factors and reason', () => {
    const [OLD, NEW] = [other('OLD', [10, 11, 12, 13, 14, 15]), other('NEW', [null, null, null, 50, 52, 55])];
    const main = {
      ...input,
      bars: [100, 104, 108, 110, 115, 121].map((close, i) => bar(i, close)),
      visible: { from: 0, to: 5 },
    };
    for (const own of [logarithm, null]) {
      const before = scaleInUse({
        ...main,
        chosen: scaleWith({ logarithm: own ?? undefined, labels: percent }, [OLD]),
      });
      expect(before).toMatchObject({
        logarithm: own,
        labels: 'percent',
        base: { close: 100 },
        factors: new Map([[OLD.key, 10]]),
      });
      const held = { axis: new PriceAxis(range, 200, own), before };
      const now = {
        ...main,
        chosen: scaleWith({}, [NEW, OLD]),
        visible: { from: 3, to: 5 },
        picked: 'loading',
      } as const;
      expect(scaleInUse({ ...now, held })).toEqual(before);
    }
  });
});

describe('other symbols on a logarithm', () => {
  const main = { ...input, symbolName: 'MAIN', bars: [100, 104, 108, 110, 115, 121].map((close, i) => bar(i, close)) };
  const from = (first: number, ...others: ReturnType<typeof other>[]) =>
    scaleInUse({ ...main, visible: { from: first, to: 5 }, chosen: scaleWith({ logarithm }, others) });
  const OIL = other('OIL', [20, 18.27, -36.98, 8.91, 13.64, 15]);
  const OLD = other('OLD', [10, 11, 12, 13, 14, 15]);
  const COIN = other('COIN', [0.00002, 0.000021, 0.00003, 0.00002, 0.00002, 0.00004]);
  const LUNA = other('LUNA', [80, 60, 30, 1, 0.01, 0.003]);
  const lastOf = (scale: ScaleInUse, { key, price }: ReturnType<typeof other>) =>
    percentOf(price(5)! * scale.factors.get(key)!, scale.base!.close);

  test('a price at or below 0 of another symbol: linear, and for whom', () => {
    expect(from(0, OLD, OIL)).toMatchObject({ logarithm: null, linearFor: 'OIL', labels: 'percent' });
    expect(lastOf(from(0, OIL), OIL)).toBeCloseTo(-25, 9);
    expect(from(3, OIL)).toMatchObject({ logarithm, linearFor: null, base: { close: 110 } });
    expect(lastOf(from(3, OIL), OIL)).toBeCloseTo(68.35, 2);
  });

  test('one without a percentage does not count', () => {
    expect(from(2, OIL, OLD)).toMatchObject({ logarithm, linearFor: null });
  });

  test('one that begins later has no price before it, which is none near 0', () => {
    expect(from(0, other('GAPS', [5, null, 5, null, 5, 5]))).toMatchObject({ logarithm, linearFor: null });
  });

  test('a coin at 0.00002 is not near 0', () => {
    expect(from(0, COIN)).toMatchObject({ logarithm, linearFor: null });
    expect(lastOf(from(0, COIN), COIN)).toBeCloseTo(100, 9);
  });

  test('what lies below the axis counts like 0', () => {
    expect(from(0, LUNA)).toMatchObject({ logarithm: null, linearFor: 'LUNA' });
  });

  test('the main symbol is named first', () => {
    const bars = main.bars.map((each, i) => (i === 4 ? bar(4, 0) : each));
    expect(
      scaleInUse({ ...main, bars, visible: { from: 0, to: 5 }, chosen: scaleWith({ logarithm }, [OIL]) }).linearFor,
    ).toBe('MAIN');
  });
});
