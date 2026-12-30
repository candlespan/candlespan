import { describe, expect, test } from 'vitest';
import * as entry from '../../../src/indicators.ts';
import { candle, compareWithSecond } from '../../helpers/indicator-cases.ts';
import { about, barsOf } from '../../helpers/indicator-chart.ts';
import { expectClose, valuesOf } from '../../helpers/indicator-values.ts';
import * as rates from '../../helpers/slow-rates.ts';

const { closes } = rates;
const { NaN: none } = Number;

compareWithSecond({
  momentum: [
    entry.momentum,
    (bars, pick) => {
      const length = pick(1, 30);
      return [{ length }, bars.map((bar, i) => (i < length ? NaN : bar.close - bars[i - length]!.close))];
    },
  ],
  roc: [
    entry.roc,
    (bars, pick) => {
      const length = pick(1, 30);
      return [{ length }, rates.slowRoc(closes(bars), length)];
    },
  ],
  trix: [
    entry.trix,
    (bars, pick) => {
      const [length, signal] = [pick(1, 20), pick(1, 9)];
      return [{ length, signal }, rates.slowTrix(closes(bars), length, signal)];
    },
  ],
  ppo: [
    entry.ppo,
    (bars, pick) => {
      const [fast, slow, signal] = [pick(1, 12), pick(13, 30), pick(1, 9)];
      return [{ fast, slow, signal }, rates.slowPercent(closes(bars), fast, slow, signal)];
    },
  ],
  coppock: [
    entry.coppock,
    (bars, pick) => {
      const [long, short, length] = [pick(1, 20), pick(1, 20), pick(1, 15)];
      return [{ long, short, length }, rates.slowCoppock(closes(bars), long, short, length)];
    },
  ],
  kst: [
    entry.kst,
    (bars, pick) => {
      const [r1, r2, r3, r4, m1, m2, m3, m4, signal] = Array.from({ length: 9 }, () => pick(1, 20)) as [
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
      ];
      const inputs = { rate1: r1, rate2: r2, rate3: r3, rate4: r4, mean1: m1, mean2: m2, mean3: m3, mean4: m4, signal };
      return [inputs, rates.slowKst(closes(bars), [r1, r2, r3, r4], [m1, m2, m3, m4], signal)];
    },
  ],
  stochasticRsi: [
    entry.stochasticRsi,
    (bars, pick) => {
      const [rsiLength, length, smoothing, signal] = [pick(2, 20), pick(1, 20), pick(1, 5), pick(1, 5)];
      return [
        { rsiLength, length, smoothing, signal },
        rates.slowStochRsi(closes(bars), rsiLength, length, smoothing, signal),
      ];
    },
  ],
  awesomeOscillator: [
    entry.awesomeOscillator,
    (bars, pick) => {
      const [fast, slow] = [pick(1, 10), pick(5, 40)];
      return [{ fast, slow }, rates.slowAwesome(bars, fast, slow)];
    },
  ],
  ultimateOscillator: [
    entry.ultimateOscillator,
    (bars, pick) => {
      const [short, middle, long] = [pick(1, 9), pick(5, 20), pick(9, 40)];
      return [{ short, middle, long }, rates.slowUltimate(bars, short, middle, long)];
    },
  ],
  trueStrength: [
    entry.trueStrength,
    (bars, pick) => {
      const [long, short, signal] = [pick(1, 30), pick(1, 15), pick(1, 15)];
      return [{ long, short, signal }, rates.slowTsi(closes(bars), long, short, signal)];
    },
  ],
  chandeMomentum: [
    entry.chandeMomentum,
    (bars, pick) => {
      const length = pick(1, 30);
      return [{ length }, rates.slowCmo(closes(bars), length)];
    },
  ],
  connorsRsi: [
    entry.connorsRsi,
    (bars, pick) => {
      const [length, streak, rank] = [pick(2, 9), pick(2, 5), pick(10, 60)];
      return [{ length, streak, rank }, rates.slowConnors(closes(bars), length, streak, rank)];
    },
  ],
  fisherTransform: [
    entry.fisherTransform,
    (bars, pick) => {
      const length = pick(1, 30);
      return [{ length }, rates.slowFisher(bars, length)];
    },
  ],
  detrendedPrice: [
    entry.detrendedPrice,
    (bars, pick) => {
      const length = pick(1, 40);
      return [{ length }, rates.slowDpo(closes(bars), length)];
    },
  ],
  balanceOfPower: [
    entry.balanceOfPower,
    (bars, pick) => {
      const length = pick(1, 30);
      return [{ length }, rates.slowBop(bars, length)];
    },
  ],
});

describe('worked out by hand', () => {
  test('Momentum and ROC 2', () => {
    const bars = barsOf([4, 5, 5, 4]);
    expectClose(valuesOf(entry.momentum, bars, { length: 2 }), { value: [none, none, 1, -1] });
    expectClose(valuesOf(entry.roc, bars, { length: 2 }), { value: [none, none, 25, -20] });
  });

  // Gains 2 + 1, losses 1.
  test('CMO 3', () =>
    expectClose(valuesOf(entry.chandeMomentum, barsOf([5, 7, 6, 7]), { length: 3 }), {
      value: [none, none, none, 50],
    }));

  // Lengths 1, 1 and 2. Bar 2: pressure 11 - 9 = 2 of a range 12 - 9 = 3. Bar 3: 10 - 10 = 0 of 11.5 - 10 = 1.5.
  test('Ultimate oscillator', () => {
    const bars = [candle(10, 8, 9, 0), candle(12, 10, 11, 1), candle(11.5, 10, 10, 2)];
    expectClose(valuesOf(entry.ultimateOscillator, bars, { short: 1, middle: 1, long: 2 }), {
      value: [none, none, (100 * (2 / 4.5)) / 7],
    });
  });

  // The median is at the top of the window: 0.66 * 0.5 = 0.33, then 0.33 + 0.67 * 0.33.
  test('Fisher transform 2', () => {
    const [one, two] = [0.33, 0.5511];
    const first = 0.5 * Math.log((1 + one) / (1 - one));
    const second = 0.5 * Math.log((1 + two) / (1 - two)) + first / 2;
    expectClose(valuesOf(entry.fisherTransform, barsOf([1, 2, 3]), { length: 2 }), {
      fisher: [none, first, second],
      trigger: [none, none, first],
    });
  });
});

test('the columns of the awesome oscillator are red below the one before', () => {
  const bars = barsOf([1, 2, 4, 5, 5, 9, 13]);
  const { value } = entry.awesomeOscillator.calculate(
    bars,
    { fast: 1, slow: 2, upColor: '', downColor: '' },
    about(),
  ) as unknown as { value: { colors: unknown[] } };
  // Half of each move: 0.5, 1, 0.5, 0, 2, 2.
  expect(value.colors).toEqual([null, null, null, 'downColor', 'downColor', null, null]);
});
