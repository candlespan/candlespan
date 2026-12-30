// What a trader meets besides the lines: the levels in the pane, and the inputs that do not go together.
import { expect, test } from 'vitest';
import { builtIn, correlation } from '../../../src/indicators.ts';
import { checkInputs, type Indicator } from '../../../src/indicators/define.ts';

const all: readonly Indicator[] = [...builtIn, correlation(['SPX']) as unknown as Indicator];

test('the levels are where traders know them', () => {
  expect(Object.fromEntries(all.flatMap(({ id, levels }) => (levels ? [[id, levels]] : [])))).toEqual({
    ...{
      rsi: [30, 70],
      stochastic: [20, 80],
      'stochastic-rsi': [20, 80],
      mfi: [20, 80],
      'williams-r': [-80, -20],
      cci: [-100, 100],
    },
    ...{
      'ultimate-oscillator': [30, 70],
      'connors-rsi': [10, 90],
      'chande-momentum': [-50, 50],
      aroon: [30, 70],
      'aroon-oscillator': [0],
      vortex: [1],
    },
    ...{ 'percent-b': [0, 1], choppiness: [38.2, 61.8], 'mass-index': [26.5, 27], correlation: [1, 0, -1] },
    ...{
      momentum: [0],
      roc: [0],
      trix: [0],
      coppock: [0],
      kst: [0],
      'true-strength-index': [0],
      'fisher-transform': [0],
      'detrended-price': [0],
      'balance-of-power': [0],
    },
    ...{ 'chaikin-money-flow': [0], 'chaikin-oscillator': [0], 'force-index': [0], 'ease-of-movement': [0] },
  });
});

test('the fast length has to be below the slow one, and the step of the SAR at most its maximum', () => {
  const fits = (id: string, inputs: object) =>
    'values' in
    checkInputs(
      all.find((each) => each.id === id)!,
      inputs as never,
      (text) => text,
    );
  for (const id of ['macd', 'ppo', 'chaikin-oscillator', 'volume-oscillator', 'kama']) {
    expect(
      [5, 9, 10, 11].map((fast) => fits(id, { fast, slow: 10 })),
      id,
    ).toEqual([true, true, false, false]);
  }
  expect([0.1, 0.2, 0.3].map((step) => fits('parabolic-sar', { step, most: 0.2 }))).toEqual([true, true, false]);
});

test('the outer pivots do not make the candles small', () => {
  const { plots } = all.find(({ id }) => id === 'pivot-points')!;
  expect(Object.keys(plots).filter((plot) => (plots[plot] as { scales?: boolean }).scales === false)).toEqual([
    'r2',
    'r3',
    's2',
    's3',
  ]);
});
