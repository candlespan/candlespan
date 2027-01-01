import { describe, expect, it, vi } from 'vitest';
import { autoRange, placed, PriceAxis, type PriceRange } from '../../../src/scale/price-axis.ts';
import { logarithm } from '../../../src/scales/logarithm.ts';
import { bar } from '../../helpers/bars.ts';
import { numbers } from '../../helpers/numbers.ts';

describe('price axis', () => {
  it('fits the given bars with a 10% margin', () => {
    const bars = [bar(0, 500), { ...bar(1), low: 100, high: 150 }, { ...bar(2), low: 120, high: 200 }, bar(3, 1)];
    expect(autoRange(bars, 1, 2, 0.01, 0.1)).toEqual({ min: 90, max: 210 });
    expect(autoRange(bars, 1, 2, 0.01, 0.5)).toEqual({ min: 50, max: 250 });
    expect(autoRange(bars, 1, 2, 0.01, 0)).toEqual({ min: 100, max: 200 });
  });

  it('fits another range as well', () => {
    const bars = [{ ...bar(0), low: 100, high: 200 }];
    expect(autoRange(bars, 0, 0, 0.01, 0.1, { min: 0, max: 150 })).toEqual({ min: -20, max: 220 });
    expect(autoRange(bars, 0, 0, 0.01, 0.1, { min: 150, max: 160 })).toEqual(autoRange(bars, 0, 0, 0.01, 0.1));
  });

  it('leaves a share free above, if that is more than the margin', () => {
    const bars = [{ ...bar(0), low: 100, high: 200 }];
    expect(autoRange(bars, 0, 0, 0.01, 0.1, null, null, 0.05)).toEqual({ min: 90, max: 210 });
    const { min, max } = autoRange(bars, 0, 0, 0.01, 0.1, null, null, 0.25);
    expect(min).toBe(90);
    expect((max - 200) / (max - min)).toBeCloseTo(0.25, 10);
  });

  it('pads a flat price', () => {
    for (const margin of [0, 0.1, 1]) {
      const range = autoRange([bar(0, 10)], 0, 0, 0.01, margin);
      expect(range.min).toBeCloseTo(9.9, 10);
      expect(range.max).toBeCloseTo(10.1, 10);
    }
  });

  it('treats float noise as flat, but not a span of one tick', () => {
    const noise = autoRange([{ ...bar(0), low: 0.3, high: 0.1 + 0.2 }], 0, 0, 0.01, 0.1);
    expect(noise.max - noise.min).toBeCloseTo(0.2, 10);
    const tick = autoRange([{ ...bar(0), low: 10, high: 10.01 }], 0, 0, 0.01, 0.1);
    expect(tick.max - tick.min).toBeCloseTo(0.012, 10);
  });

  it('fits a move that is smaller than the tick, as in the history of a share that was split', () => {
    const { min, max } = autoRange([{ ...bar(0), low: 0.0352, high: 0.0401 }], 0, 0, 0.01, 0.1);
    expect([min, max]).toEqual([expect.closeTo(0.03471, 10), expect.closeTo(0.04059, 10)]);
  });

  it('an average of equal prices that is off by less than half a tick is no move', () => {
    for (const own of [null, logarithm]) {
      const { min, max } = autoRange([bar(0, 1), bar(1, 1)], 0, 1, 0.0001, 0.1, { min: 0.999995, max: 1 }, own);
      expect([min, max]).toEqual([expect.closeTo(0.999, 4), expect.closeTo(1.001, 4)]);
    }
    // One that is further off gets its margin as next to any other prices.
    expect(autoRange([bar(0, 100)], 0, 0, 0.01, 0.1, { min: 0, max: 150 })).toEqual({ min: -15, max: 165 });
  });

  it('a flat price has a place, however large it is for its tick', () => {
    for (const price of [2.5e9, -2.5e9, 1.6e9, 1e15]) {
      // Also with the float error of an average.
      for (const other of [null, { min: price, max: price + Math.abs(price) * 4e-16 }]) {
        for (const own of price > 0 ? [null, logarithm] : [null]) {
          const axis = new PriceAxis(autoRange([bar(0, price)], 0, 0, 1e-8, 0.1, other, own), 472, own);
          expect(axis.y(price)).toBeCloseTo(236, 0);
          if (!own) {
            expect(axis.ticks(1e-8, 40).length).toBeGreaterThan(5);
          }
        }
      }
    }
    const noise = autoRange([{ ...bar(0), low: 0, high: 0.1 + 0.2 - 0.3 }], 0, 0, 0.01, 0.1);
    expect(noise.max - noise.min).toBeCloseTo(0.2, 10);
  });

  it('handles negative prices', () => {
    expect(autoRange([{ ...bar(0), low: -40, high: -20 }], 0, 0, 0.01, 0.1)).toEqual({ min: -42, max: -18 });
  });

  it('maps, scales and shifts', () => {
    const range = { min: 0, max: 100 };
    const axis = new PriceAxis(range, 200);
    expect(axis.y(75)).toBe(50);
    expect(axis.value(50)).toBe(75);
    expect(axis.scaled(2, { auto: range, tickSize: 0.01 })).toEqual({ min: -50, max: 150 });
    expect(axis.moved(20, { auto: range, tickSize: 0.01 })).toEqual({ min: 10, max: 110 });
  });

  it('does the same far from zero', () => {
    const range = { min: 300, max: 400 };
    const axis = new PriceAxis(range, 200);
    expect(axis.y(375)).toBe(50);
    expect(axis.value(50)).toBe(375);
    expect(axis.scaled(2, { auto: range, tickSize: 0.01 })).toEqual({ min: 250, max: 450 });
    expect(axis.moved(20, { auto: range, tickSize: 0.01 })).toEqual({ min: 310, max: 410 });
  });

  it('with changes only what is named', () => {
    const axis = new PriceAxis({ min: 0, max: 100 }, 200);
    const lower = axis.with({ height: 100 });
    expect([lower.y(75), lower.range]).toEqual([25, { min: 0, max: 100 }]);
    const other = axis.with({ range: { min: 0, max: 50 } });
    expect([other.height, other.range]).toEqual([200, { min: 0, max: 50 }]);
    expect([axis.height, axis.range]).toEqual([200, { min: 0, max: 100 }]);
  });

  it('ticks are those of priceTicks', () => {
    expect(new PriceAxis({ min: 0, max: 100 }, 200).ticks(0.01, 40)).toEqual([0, 20, 40, 60, 80, 100]);
  });
});

it('scaled keeps a hand-scaled range drawable', () => {
  const auto = { min: 90, max: 110 };
  const span = (range: PriceRange) => range.max - range.min;
  const scaled = (range: PriceRange, factor: number) =>
    new PriceAxis(range, 200).scaled(factor, { auto, tickSize: 0.01 });
  let range = auto;
  for (let i = 0; i < 2000; i++) {
    range = scaled(range, 0.5);
  }
  expect(span(range)).toBeCloseTo(0.05);
  for (let i = 0; i < 2000; i++) {
    range = scaled(range, 2);
  }
  expect(span(range)).toBeCloseTo(20_000);
  // A flat price can be zoomed out to 100 times itself, and one near zero to 1000 ticks.
  const wide = (price: number) => {
    const axis = new PriceAxis({ min: price - 1e9, max: price + 1e9 }, 200);
    return span(axis.scaled(1, { auto: { min: price, max: price }, tickSize: 0.01 }));
  };
  expect(wide(100)).toBeCloseTo(10_000);
  expect(wide(0)).toBeCloseTo(10);
  expect(scaled({ min: NaN, max: 1 }, 1)).toBe(auto);
  expect(scaled({ min: -Infinity, max: Infinity }, 1)).toBe(auto);
});

describe.each([
  ['a linear scale', null],
  ['a logarithm', logarithm],
])('scaled on %s', (_, own) => {
  const zoomed = (low: number, high: number, tickSize: number, ...factors: number[]) => {
    const auto = autoRange([{ ...bar(0), low, high }], 0, 0, tickSize, 0.1, null, own);
    let axis = new PriceAxis(auto, 472, own);
    for (const factor of factors) {
      axis = axis.with({ range: axis.scaled(factor, { auto, tickSize }) });
    }
    return axis;
  };

  it('a zoom in never makes the candles of a quiet market smaller', () => {
    const quiet = [
      [2.41, 2.43, 0.01],
      [2.41, 2.42, 0.01],
      [4999.25, 4999.75, 0.25],
      [0.0352, 0.0401, 0.01],
    ] as const;
    // The last one is higher than 5 ticks from the start.
    for (const [low, high, tickSize] of [...quiet, [2.4, 2.45, 0.01]] as const) {
      const height = (...factors: number[]) => {
        const axis = zoomed(low, high, tickSize, ...factors);
        return axis.y(low) - axis.y(high);
      };
      const before = height();
      expect(before).toBeCloseTo(472 / 1.2, 0);
      expect(height(0.95)).toBeGreaterThan(before - 1e-3);
      expect(height(0.95, 0.95, 0.95)).toBeGreaterThan(before - 1e-3);
      expect(height(1.1)).toBeCloseTo(before / 1.1, 0);
    }
  });

  it('nor when other prices have come since the zoom before', () => {
    const { range } = zoomed(2.41, 2.43, 0.01, 0.95);
    const later = new PriceAxis(range, 472, own);
    const limits = { auto: { min: 2.4, max: 2.48 }, tickSize: 0.01 };
    const height = (factor: number) => {
      const axis = later.with({ range: later.scaled(factor, limits) });
      return axis.y(2.41) - axis.y(2.43);
    };
    const before = later.y(2.41) - later.y(2.43);
    expect(height(0.99)).toBeCloseTo(before, 6);
    expect(height(1.05)).toBeCloseTo(before / 1.05, 1);
  });

  it('a range has a height, however large the price is for its tick', () => {
    const { range } = zoomed(2.5e9, 2.5e9, 1e-8, ...Array<number>(100).fill(0.5));
    expect(range.max - range.min).toBeCloseTo(0.0025, 4);
  });
});

/** 20,000 of them: prices from -1e6 to 1e6, spans from 1e-4 to 1e6, heights from 1 to 2000. `share` is from 0 to 1. */
function* cases() {
  const next = numbers(7);
  const share = () => next(0, 1e6) / 1e6;
  for (let i = 0; i < 20_000; i++) {
    const min = -1e6 + 2e6 * share();
    yield { range: { min, max: min + 10 ** (-4 + 10 * share()) }, height: 1 + 1999 * share(), share };
  }
}

it('gives the same bits as the formulas before it', () => {
  const yOfPrice = (range: PriceRange, height: number, price: number) =>
    ((range.max - price) / (range.max - range.min)) * height;
  const priceAtY = (range: PriceRange, height: number, y: number) => range.max - (y / height) * (range.max - range.min);
  const scaleRange = (range: PriceRange, factor: number): PriceRange => {
    const center = (range.min + range.max) / 2;
    const half = ((range.max - range.min) / 2) * factor;
    return { min: center - half, max: center + half };
  };
  const shiftRange = (range: PriceRange, height: number, dy: number): PriceRange => {
    const shift = (dy / height) * (range.max - range.min);
    return { min: range.min + shift, max: range.max + shift };
  };
  const limitRange = (range: PriceRange, now: PriceRange, auto: PriceRange, tickSize: number): PriceRange => {
    if (!Number.isFinite(range.min) || !Number.isFinite(range.max)) {
      return auto;
    }
    const center = (range.min + range.max) / 2;
    const min = Math.max(Math.min(5 * tickSize, auto.max - auto.min, now.max - now.min), Math.abs(center) * 1e-12);
    const max = Math.max(1000 * (auto.max - auto.min), 100 * Math.abs(center), 1000 * tickSize);
    const span = range.max - range.min;
    const limited = Math.min(max, Math.max(min, span));
    return limited === span ? range : { min: center - limited / 2, max: center + limited / 2 };
  };
  const wrong: string[] = [];
  for (const { range, height, share } of cases()) {
    const axis = new PriceAxis(range, height);
    const price = range.min + (3 * share() - 1) * (range.max - range.min);
    const [y, dy, factor] = [(3 * share() - 1) * height, (2 * share() - 1) * height, 10 ** (12 * share() - 6)];
    const limits = { auto: { min: range.min, max: range.min + 1e3 * share() }, tickSize: 0.01 };
    const [moved, scaled] = [axis.moved(dy, limits), axis.scaled(factor, limits)];
    const [shifted, limited] = [
      shiftRange(range, height, dy),
      limitRange(scaleRange(range, factor), range, limits.auto, 0.01),
    ];
    const pairs = [
      [axis.y(price), yOfPrice(range, height, price)],
      [axis.value(y), priceAtY(range, height, y)],
      [moved.min, shifted.min],
      [moved.max, shifted.max],
      [scaled.min, limited.min],
      [scaled.max, limited.max],
    ];
    pairs.forEach(([now, before], i) => {
      if (!Object.is(now, before)) {
        wrong.push(`${i} of ${range.min} to ${range.max}, ${height} px: ${now}, not ${before}`);
      }
    });
  }
  expect(wrong).toEqual([]);
});

it('value is the opposite of y', () => {
  const wrong: string[] = [];
  for (const { range, height, share } of cases()) {
    const axis = new PriceAxis(range, height);
    const price = range.min + share() * (range.max - range.min);
    const off = Math.abs(axis.value(axis.y(price)) - price);
    if (!(off <= 1e-12 * Math.max(Math.abs(range.min), Math.abs(range.max)))) {
      wrong.push(`${price} is off by ${off}`);
    }
  }
  expect(wrong).toEqual([]);
});

describe('on a logarithm', () => {
  const axis = new PriceAxis({ min: 1, max: 100 }, 200, logarithm);
  const by = (min: number, max: number, tickSize = 0.01) => ({ auto: { min, max }, tickSize });
  const flat = (price: number, margin = 0.1) => autoRange([bar(0, price)], 0, 0, 0.01, margin, null, logarithm);
  /** Equal but for a float error. */
  const expectRange = (range: PriceRange, min: number, max: number) => {
    const same = Math.abs(range.min / min - 1) < 1e-9 && Math.abs(range.max / max - 1) < 1e-9;
    if (!same) {
      expect(range).toEqual({ min, max });
    }
  };

  it('the same factor has the same height', () => {
    expect([1, 10, 100].map((price) => axis.y(price))).toEqual([200, 100, 0]);
    expect(axis.value(100)).toBeCloseTo(10, 9);
    expect(axis.value(50)).toBeCloseTo(31.622776601683793, 9);
    expect(axis.with({ height: 100 }).y(10)).toBe(50);
    expect(axis.with({ range: { min: 10, max: 1000 } }).y(100)).toBeCloseTo(100, 9);
  });

  it('value is the opposite of y', () => {
    const wrong: string[] = [];
    const next = numbers(11);
    const share = () => next(0, 1e6) / 1e6;
    for (let i = 0; i < 20_000; i++) {
      const min = 10 ** (-6 + 18 * share());
      const any = new PriceAxis(
        { min, max: min * 10 ** (Math.log10(1.0001) + 8 * share()) },
        1 + 1999 * share(),
        logarithm,
      );
      const price = min * (any.range.max / min) ** share();
      const off = Math.abs(any.value(any.y(price)) / price - 1);
      if (!(off <= 1e-10)) {
        wrong.push(`${price} is off by ${off}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('leaves the same share of the height free above as on a linear scale', () => {
    const bars = [{ ...bar(0), low: 10, high: 100 }];
    const { min, max } = autoRange(bars, 0, 0, 0.01, 0.1, null, logarithm, 0.3);
    const [bottom, high, top] = [min, 100, max].map(Math.log10) as [number, number, number];
    expect((top - high) / (top - bottom)).toBeCloseTo(0.3);
  });

  it('what has no place is NaN, and the logarithm is not asked', () => {
    const asked = { to: vi.fn(Math.log), from: vi.fn(Math.exp), ticks: logarithm.ticks };
    for (const range of [
      { min: 1, max: 100 },
      { min: -5, max: 100 },
      { min: 0, max: Infinity },
    ]) {
      const own = new PriceAxis(range, 200, asked);
      expect([0, -5, NaN, Infinity].map((price) => own.y(price))).toEqual([NaN, NaN, NaN, NaN]);
      expect([NaN, Infinity, -Infinity].map((y) => own.value(y))).toEqual([NaN, NaN, NaN]);
    }
    axis.with({}).y(5);
    expect(asked.to.mock.calls.filter(([price]) => !(price > 0 && price < Infinity))).toEqual([]);
    expect(asked.from.mock.calls.filter(([place]) => !Number.isFinite(place))).toEqual([]);
  });

  it('the margin is a share of the height', () => {
    const bars = [
      { ...bar(0), low: 1, high: 50 },
      { ...bar(1), low: 2, high: 100 },
    ];
    expectRange(autoRange(bars, 0, 1, 0.01, 0.1, null, logarithm), 0.6309573444801932, 158.4893192461114);
  });

  it('a flat price', () => {
    for (const margin of [0, 0.1, 1]) {
      expectRange(flat(10, margin), 10 / 1.01, 10.1);
    }
    expectRange(flat(0.01), 0.0051, 0.11);
    // A billionth is a float error, less than half a tick is not.
    const high = (to: number) => autoRange([{ ...bar(0), low: 10, high: to }], 0, 0, 0.01, 0, null, logarithm);
    expectRange(high(10 + 9e-9), 10 / 1.01, 10.1);
    expectRange(high(10.0049), 10, 10.0049);
  });

  it('a cheap bar can be seen next to a price of 100,000', () => {
    const bars = [
      { ...bar(0), low: 370, high: 400 },
      { ...bar(1), low: 370, high: 100_000 },
    ];
    const height = (own: typeof logarithm | null) => {
      const all = new PriceAxis(autoRange(bars, 0, 1, 0.01, 0.1, null, own), 400, own);
      return all.y(370) - all.y(400);
    };
    expect(height(logarithm)).toBeGreaterThan(4);
    expect(height(null)).toBeLessThan(0.2);
  });

  it('zoom around the middle in places', () => {
    expectRange(axis.scaled(2, by(1, 100)), 0.1, 1000);
    expectRange(axis.scaled(0.5, by(1, 100)), Math.sqrt(10), 10 * Math.sqrt(10));
  });

  it('at least 5 ticks high', () => {
    const small = new PriceAxis({ min: 9, max: 100 / 9 }, 200, logarithm);
    expectRange(small.scaled(1e-6, by(90, 110)), 9.975031249951172, 10.025031249951176);
    // 8 ticks may become 7.
    const { min, max } = new PriceAxis({ min: 10, max: 10.08 }, 200, logarithm).scaled(7 / 8, by(90, 110));
    expect(max - min).toBeCloseTo(0.07, 6);
  });

  it('a range that a drag has made lower than 5 ticks does not jump', () => {
    const lowest = new PriceAxis({ min: 0.0051, max: 0.0204 }, 200, logarithm);
    expectRange(lowest.scaled(0.5, by(90, 110)), 0.0051, 0.0204);
    expectRange(lowest.scaled(2, by(90, 110)), 0.0051, 0.0816);
  });

  it('at most a factor of 1e6 beyond the prices', () => {
    for (const factor of [10, 1e9]) {
      expectRange(axis.scaled(factor, by(90, 110)), 0.0051, 1.1e8);
      expectRange(axis.scaled(factor, by(90, 110, 1e-8)), 9e-5, 1.1e8);
    }
    const low = new PriceAxis({ min: 0.01, max: 1 }, 200, logarithm);
    expectRange(low.scaled(2, by(90, 110)), 0.0051, 51);
    const { auto, tickSize } = by(90, 110);
    expect(axis.scaled(Infinity, { auto, tickSize })).toBe(auto);
  });

  it('a drag multiplies the range', () => {
    expectRange(axis.moved(100, by(1, 100)), 10, 1000);
  });

  it('a long drag stops, and keeps the height', () => {
    expectRange(axis.moved(-1e6, by(90, 110)), 0.0051, 0.51);
    expectRange(axis.moved(-1e6, by(90, 110, 1e-8)), 9e-5, 9e-3);
    expectRange(axis.moved(1e6, by(90, 110)), 1.1e6, 1.1e8);
  });

  it('a logarithm that fails in the hand gives the prices, and never NaN', () => {
    const { auto, tickSize } = by(90, 110);
    const broken = { ...logarithm, from: () => NaN };
    const failing = new PriceAxis({ min: 1, max: 100 }, 200, broken);
    expect([failing.moved(5, { auto, tickSize }), failing.scaled(2, { auto, tickSize })]).toEqual([auto, auto]);
    expect(new PriceAxis({ min: -5, max: 100 }, 200, logarithm).moved(5, { auto, tickSize })).toBe(auto);
  });

  it('no range begins where a price would round to 0', () => {
    const wrong: string[] = [];
    const next = numbers(13);
    const share = () => next(0, 1e6) / 1e6;
    for (let i = 0; i < 20_000; i++) {
      const tickSize = [0.01, 0.25, 1e-8][next(0, 2)]!;
      const price = () => Math.round(10 ** (8 * share())) * tickSize;
      const [one, other] = [price(), price()];
      const [low, high] = [Math.min(one, other), Math.max(one, other)];
      const auto = autoRange([{ ...bar(0), low, high }], 0, 0, tickSize, share(), null, logarithm);
      const start = placed(
        { min: tickSize * (3 * share() - 1), max: tickSize * 10 ** (6 * share()) },
        logarithm,
        tickSize,
      );
      const own = new PriceAxis(start ?? auto, 1 + 1999 * share(), logarithm);
      const scaled = own.scaled(10 ** (12 * share() - 6), { auto, tickSize });
      const moved = own.moved((20 * share() - 10) * own.height, { auto, tickSize });
      for (const [name, range] of Object.entries({ auto, start, scaled, moved })) {
        if (!range) {
          continue;
        }
        const lowest = Math.round(own.with({ range }).value(own.height) / tickSize);
        if (!(lowest >= 1 && range.max > range.min)) {
          wrong.push(`${name}: ${range.min} to ${range.max}, tick ${tickSize}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });

  it('ticks of the logarithm, without what it must not give', () => {
    const ticks = vi.fn(() => [0, 1, NaN, 500, 10, Infinity]);
    expect(new PriceAxis({ min: 1, max: 100 }, 200, { ...logarithm, ticks }).ticks(0.01, 40)).toEqual([1, 10]);
    expect(ticks.mock.calls).toEqual([[{ min: 1, max: 100 }, 200, 0.01, 40, 0]]);
    expect(new PriceAxis({ min: 40, max: 95 }, 500, logarithm).ticks(0.01, 40)).toEqual([
      40, 45, 50, 55, 60, 65, 70, 80, 90,
    ]);
  });
});

it('placed: the range as it can stand on a scale', () => {
  const on = (min: number, max: number, own: typeof logarithm | null = logarithm) => placed({ min, max }, own, 0.01);
  for (const [min, max] of [
    [-1, 5],
    [0, 5],
    [0.001, 0.004],
    [5, 5],
    [5, 1],
    [NaN, 5],
    [5, NaN],
    [5, Infinity],
  ] as const) {
    expect(on(min, max)).toBeNull();
    expect(on(min, max, null)).toEqual({ min, max });
  }
  expect(on(0.001, 5)).toEqual({ min: 0.0051, max: 5 });
  const range = { min: 1, max: 5 };
  for (const own of [logarithm, null]) {
    expect(placed(range, own, 0.01)).toBe(range);
  }
  // One that has no places, or gives a higher price a lower one, is no logarithm.
  for (const to of [
    () => NaN,
    () => Infinity,
    (price: number) => 1 / Math.max(0, 5 - price),
    (price: number) => -price,
  ]) {
    for (const [min, max] of [
      [1, 5],
      [5, 1],
    ] as const) {
      expect(on(min, max, { ...logarithm, to } as typeof logarithm)).toBeNull();
    }
  }
});

it('works until its logarithm fails', () => {
  let place = Math.log;
  const own = (range: PriceRange, to: typeof logarithm | null) => new PriceAxis(range, 200, to);
  const axis = own({ min: 1, max: 100 }, { ...logarithm, to: (price) => place(price) });
  expect([axis.works, own({ min: -1, max: 5 }, null).works]).toEqual([true, true]);
  place = () => NaN;
  expect(axis.works).toBe(false);
});
