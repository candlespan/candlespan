// A new price takes the same work on a chart of thousands of bars as on a short one.
import { expect, test } from 'vitest';
import { builtIn } from '../../../src/indicators.ts';
import {
  checkInputs,
  defineIndicator,
  english,
  type Indicator,
  type InputValues,
} from '../../../src/indicators/define.ts';
import { formulaOf } from '../../../src/indicators/formulas.ts';
import { ValuesNow } from '../../../src/indicators/values-now.ts';
import type { Bar } from '../../../src/types.ts';
import { generateBars } from '../../helpers/bars.ts';
import { about } from '../../helpers/indicator-chart.ts';

const BARS = 2000;

test.each(
  builtIn
    .filter(({ calculate }) => formulaOf(calculate as Indicator['calculate']))
    .map((indicator) => [indicator.name, indicator as unknown as Indicator] as const),
)('%s: with a new price and a new bar it looks only at the last bars', (_, indicator) => {
  let oldest = Infinity;
  const watched = ({ time, ...numbers }: Bar, at: number): Bar =>
    Object.defineProperties(
      { time } as Bar,
      Object.fromEntries(
        Object.entries(numbers).map(([name, value]) => [name, { get: () => ((oldest = Math.min(oldest, at)), value) }]),
      ),
    );
  const all = generateBars(BARS + 50, { step: 900_000 }).map(watched);
  const { values: inputs } = checkInputs(indicator, {}, english) as { values: InputValues };
  const values = new ValuesNow(defineIndicator(indicator), inputs, (cause) => {
    throw cause;
  });
  const known = { ...about(false), interval: '15m' as const, waited: 0 };
  values.update({ ...known, bars: all.slice(0, BARS) });
  values.read();
  expect(oldest).toBe(0);
  let bars = all.slice(0, BARS);
  for (let i = 0; i < 50; i++) {
    oldest = Infinity;
    const isNew = i % 3 === 2;
    const changedFrom = bars.length - 1;
    bars = isNew
      ? [...bars, all[bars.length]!]
      : [
          ...bars.slice(0, -1),
          watched({ ...generateBars(1, { seed: i })[0]!, time: bars.at(-1)!.time }, bars.length - 1),
        ];
    values.update({ ...known, bars, changedFrom });
    const before = values.read();
    // The longest window has 100 bars, and some take it twice.
    expect(oldest).toBeGreaterThan(BARS - 250);
    expect(values.read()).toBe(before);
  }
});

test('one that a page has made of ours goes on alike, and with a formula of its own through all bars', () => {
  const wma = builtIn.find(({ id }) => id === 'wma') as unknown as Indicator;
  expect(formulaOf(defineIndicator({ ...wma, name: 'Ours' }).calculate)).toBe(formulaOf(wma.calculate));
  expect(
    formulaOf(defineIndicator({ ...wma, calculate: (...given) => wma.calculate(...given) }).calculate),
  ).toBeUndefined();
  expect(formulaOf(wma.calculate)).toBeDefined();
});

/** One indicator on a chart, and what a new one shows for the same bars. */
function chartOf(id: string, inputs: InputValues) {
  const indicator = builtIn.find((each) => each.id === id) as unknown as Indicator;
  const known = { ...about(true), waited: 0 };
  const live = new ValuesNow(indicator, inputs, (cause) => {
    throw cause;
  });
  return (bars: readonly Bar[], changedFrom?: number) => {
    const fresh = new ValuesNow(indicator, inputs, (cause) => {
      throw cause;
    });
    fresh.update({ ...known, bars });
    live.update({ ...known, bars, changedFrom });
    return [live.read(), fresh.read()] as const;
  };
}

test('what is said of the bars before is not believed when it cannot be right', () => {
  const [all, other] = [generateBars(60), generateBars(60, { seed: 2 })];
  for (const [bars, changedFrom] of [
    [other, 59], // another first bar
    [[all[0]!, ...other.slice(1)], 59], // another bar just before the change
    [all.slice(0, 50), 49], // fewer bars
    [[...all, ...other], 70], // more than there were
    [[...all.slice(0, 5), ...other.slice(5)], NaN],
    [[...all.slice(0, 5), ...other.slice(5)], -1],
    [[...all.slice(0, 5), ...other.slice(5)], undefined],
  ] as const) {
    const show = chartOf('ema', { length: 3, color: '#000000', width: 1 });
    show(all);
    const [now, expected] = show(bars, changedFrom);
    expect(now).toEqual(expected);
  }
});

test('the marks of the bars before keep their texts', () => {
  const all = generateBars(200);
  const fractals = builtIn.find(({ id }) => id === 'fractals') as unknown as Indicator;
  const live = new ValuesNow(fractals, { length: 2, highColor: '#000000', lowColor: '#000000' }, (cause) => {
    throw cause;
  });
  const textsOf = (count: number, changedFrom?: number) => {
    live.update({ ...about(true), waited: 0, bars: all.slice(0, count), changedFrom });
    const { high, low } = live.read()!;
    return [high!, low!].map((plot) => Array.from(plot, (value) => live.textAt(value)));
  };
  const [high, low] = textsOf(150);
  expect([new Set(high), new Set(low)]).toEqual([new Set([undefined, 'H']), new Set([undefined, 'L'])]);
  expect(textsOf(151, 150).map((texts) => texts.slice(0, 150))).toEqual([high, low]);
});
