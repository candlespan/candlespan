// What a trader sees must not change while older bars load, whatever the inputs are, and nothing that is right is held back.
import { describe, expect, test } from 'vitest';
import * as entry from '../../../src/indicators.ts';
import { checkInputs, type Indicator, type InputValues } from '../../../src/indicators/define.ts';
import type { Bar } from '../../../src/types.ts';
import { generateBars } from '../../helpers/bars.ts';
import { about } from '../../helpers/indicator-chart.ts';
import { numbers } from '../../helpers/numbers.ts';

const OLDER = 700;
const day = { ...about(false), interval: '15m' as const };
const all: readonly Indicator[] = entry.builtIn;
/** From the first bar on: another one gives another level. */
const SUMS = ['obv', 'accumulation-distribution', 'price-volume-trend'];
/** Those that wait longer than their warmup where nobody can know the value yet. */
const WAITS = ['rsi', 'supertrend', 'kama', 'stochastic-rsi', 'connors-rsi', 'zigzag', 'parabolic-sar'];
/** Those that look at so many bars and no more. */
const WINDOWS = [
  'sma',
  'wma',
  'hma',
  'vwma',
  'lsma',
  'alma',
  'average-price',
  'ichimoku',
  'aroon',
  'aroon-oscillator',
  'vortex',
  'bollinger-bands',
  'donchian-channels',
  'envelopes',
  'percent-b',
  'bandwidth',
  'standard-deviation',
  'historical-volatility',
  'ulcer-index',
  'stochastic',
  'cci',
  'williams-r',
  'momentum',
  'roc',
  'ultimate-oscillator',
  'detrended-price',
  'chande-momentum',
  'coppock',
  'kst',
  'balance-of-power',
  'mfi',
  'chaikin-money-flow',
  'ease-of-movement',
];

/** Its defaults first, then other ones. What it does not take is left out. */
function inputsOf(indicator: Indicator, count: number): InputValues[] {
  const pick = numbers(5);
  const lengths = Object.entries(indicator.inputs).filter(
    ([name, { type }]) => (type === 'integer' || type === 'number') && !/width|opacity|size/i.test(name),
  );
  return Array.from({ length: count }, (_, i) => {
    const given = lengths.map(([name, input]) => {
      const { type, min = 0, max = 24 } = input as { type: string; min?: number; max?: number };
      return [
        name,
        type === 'integer' ? pick(min, Math.min(max, 24)) : min + ((Math.min(max, 5) - min) * pick(0, 20)) / 20,
      ];
    });
    const checked = checkInputs(indicator, i ? Object.fromEntries(given) : {}, (text) => text);
    return 'values' in checked ? [checked.values] : [];
  }).flat();
}

const linesOf = (indicator: Indicator, bars: readonly Bar[], inputs: InputValues) =>
  Object.entries(indicator.calculate(bars, inputs, day)).flatMap(([plot, values]) => {
    const list = ('colors' in values ? values.values : values) as number[];
    return indicator.plots[plot]!.type === 'mark' ? [] : [[plot, list] as const];
  });

/** By line, the first value after the warmup that is another one with the older bars. KAMA says itself that a ten thousandth of it can be. */
function flawsOf(indicator: Indicator, inputs: InputValues, whole: readonly Bar[], older = OLDER): string[] {
  const [now, later] = [whole.slice(older), whole].map((bars) => linesOf(indicator, bars, inputs)) as [
    ReturnType<typeof linesOf>,
    ReturnType<typeof linesOf>,
  ];
  const warmup = Math.ceil(indicator.warmup(inputs, day));
  return now.flatMap(([plot, values], line) => {
    const right = later[line]![1].slice(older);
    const known = right.filter((value) => !Number.isNaN(value));
    const most = (Math.max(...known) - Math.min(...known)) * (indicator.id === 'kama' ? 1e-3 : 1e-5) + 1e-12;
    const at = values.findIndex((value, i) => {
      if (i < warmup || (Number.isNaN(value) && (Number.isNaN(right[i]) || WAITS.includes(indicator.id)))) {
        return false;
      }
      return !(Math.abs(value - right[i]!) <= most);
    });
    return at < 0 ? [] : [`${plot} at bar ${at} of ${JSON.stringify(inputs)}: ${values[at]} and not ${right[at]}`];
  });
}

test.each(all.filter(({ id }) => !SUMS.includes(id)).map((indicator) => [indicator.name, indicator] as const))(
  '%s: right after its warmup, also without the older bars',
  (_, indicator) => {
    const flaws = inputsOf(indicator, 25).flatMap((inputs, seed) =>
      flawsOf(indicator, inputs, generateBars(1500, { seed: seed + 1, step: 900_000 })),
    );
    expect(flaws).toEqual([]);
  },
);

// Nothing would be wrong if they never came at all.
test.each(all.filter(({ id }) => WAITS.includes(id)).map((indicator) => [indicator.name, indicator] as const))(
  '%s: has come after ten times its warmup, although older bars exist',
  (_, indicator) => {
    const [inputs] = inputsOf(indicator, 1);
    const count = Math.min(5000, 10 * Math.ceil(indicator.warmup(inputs!, day)));
    const came = Array.from({ length: 20 }, (_, seed) =>
      linesOf(indicator, generateBars(count, { seed: seed + 1, step: 900_000 }), inputs!).every(
        ([, values]) => !Number.isNaN(values.at(-1)),
      ),
    );
    expect(came.filter(Boolean).length).toBeGreaterThanOrEqual(19);
  },
);

test.each([
  [0.02, 0.02],
  [0.005, 0.2],
  [0.005, 0.005],
  [0.001, 0.2],
])('SAR with the step %d and at most %d: no point that jumps when older bars come', (step, most) => {
  const [inputs] = inputsOf(entry.parabolicSar as unknown as Indicator, 1);
  const flaws = Array.from({ length: 30 }, (_, seed) =>
    flawsOf(
      entry.parabolicSar as unknown as Indicator,
      { ...inputs, step, most },
      generateBars(5000, { seed: seed + 1 }),
      2000,
    ),
  ).flat();
  expect(flaws).toEqual([]);
});

describe('nothing that is right is held back', () => {
  test.each(all.filter(({ id }) => WINDOWS.includes(id)).map((indicator) => [indicator.name, indicator] as const))(
    '%s begins at its warmup',
    (_, indicator) => {
      const bars = generateBars(400, { seed: 2, step: 900_000 });
      for (const inputs of inputsOf(indicator, 12)) {
        const last = Math.max(
          ...linesOf(indicator, bars, inputs).map(([, values]) => values.findIndex((value) => !Number.isNaN(value))),
        );
        expect(indicator.warmup(inputs, day), JSON.stringify(inputs)).toBe(last);
      }
    },
  );
});
