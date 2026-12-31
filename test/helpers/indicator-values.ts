import { expect } from 'vitest';
import { checkInputs, type About, type Indicator, type InputValues } from '../../src/indicators/define.ts';
import type { Bar } from '../../src/types.ts';
import { about } from './indicator-chart.ts';

type Lists = Record<string, number[]>;

/** What it calculates, by plot. A text of a mark is a NaN here. */
export function valuesOf(
  indicator: Indicator,
  bars: readonly Bar[],
  inputs: InputValues = {},
  known: About | boolean = true,
): Lists {
  const checked = checkInputs(indicator, inputs, (text) => text);
  if ('errors' in checked) {
    throw new Error(JSON.stringify(checked));
  }
  const plots = indicator.calculate(bars, checked.values, typeof known === 'boolean' ? about(known) : known);
  return Object.fromEntries(
    Object.entries(plots).map(([name, values]) => [
      name,
      Array.from('colors' in values ? values.values : values, Number),
    ]),
  );
}

export function expectClose(found: Lists, expected: Readonly<Record<string, readonly number[]>>, digits = 9): void {
  expect(Object.keys(found).sort()).toEqual(Object.keys(expected).sort());
  for (const [plot, values] of Object.entries(expected)) {
    expect(found[plot]).toHaveLength(values.length);
    values.forEach((value, i) => {
      if (Number.isNaN(value)) {
        expect(found[plot]![i], `${plot} at bar ${i}`).toBeNaN();
      } else {
        expect(found[plot]![i], `${plot} at bar ${i}`).toBeCloseTo(value, digits);
      }
    });
  }
}
