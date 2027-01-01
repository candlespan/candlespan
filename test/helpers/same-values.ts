import {
  checkInputs,
  english,
  type Indicator,
  type InputValue,
  type InputValues,
} from '../../src/indicators/define.ts';
import type { ValuesNow } from '../../src/indicators/values-now.ts';

/** Inputs that fit, mostly with short lengths, so that most bars have a value. */
export function inputsOf(indicator: Indicator, pick: (from: number, to: number) => number): InputValues {
  for (;;) {
    const inputs = Object.fromEntries(
      Object.entries(indicator.inputs).flatMap(([name, input]): [string, InputValue][] => {
        if (input.type === 'integer') {
          return [[name, Math.max(input.min ?? 1, pick(0, 3) ? pick(1, 12) : pick(1, 60))]];
        }
        if (input.type === 'number' && !name.toLowerCase().includes('width') && name !== 'size') {
          return [[name, Math.min(input.max ?? 1, Math.max(input.min ?? 0, (input.default * pick(5, 20)) / 10))]];
        }
        return input.type === 'source' ? [[name, (['open', 'median', 'typical', 'mean'] as const)[pick(0, 3)]!]] : [];
      }),
    );
    const checked = checkInputs(indicator, inputs, english);
    if ('values' in checked) {
      return checked.values;
    }
  }
}

/** What is drawn. Each of the two has numbers of its own for the texts of its marks. */
export const drawnBy = (each: ValuesNow, { plots }: Indicator) => {
  const values = each.read();
  return (
    values &&
    Object.fromEntries(
      Object.entries(values).map(([plot, list]): [string, (number | string | undefined)[]] => [
        plot,
        Array.from(list, (value) => (plots[plot]?.type === 'mark' ? each.textAt(value) : value)),
      ]),
    )
  );
};

/** Where the two are not the same, NaN and the sign of a 0 included. */
export function differenceOf(one: ReturnType<typeof drawnBy>, other: ReturnType<typeof drawnBy>): string | null {
  if (!one || !other) {
    return one === other ? null : 'only one has values';
  }
  if (String(Object.keys(one)) !== String(Object.keys(other))) {
    return `${Object.keys(one)} and ${Object.keys(other)}`;
  }
  for (const [plot, values] of Object.entries(one)) {
    const expected = other[plot]!;
    if (values.length !== expected.length) {
      return `${plot}: ${values.length} and ${expected.length} values`;
    }
    const at = values.findIndex((value, i) => !Object.is(value, expected[i]));
    if (at >= 0) {
      return `${plot} at ${at} of ${values.length}: ${values[at]} and ${expected[at]}`;
    }
  }
  return null;
}
