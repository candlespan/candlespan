// Whatever happens to the bars of a chart: each value is exactly that of a calculation over all of them, to the last bit.
import { expect, test } from 'vitest';
import { builtIn, correlation } from '../../../src/indicators.ts';
import type { Indicator } from '../../../src/indicators/define.ts';
import type { OtherBars } from '../../../src/indicators/other-bars.ts';
import { ValuesNow } from '../../../src/indicators/values-now.ts';
import type { Bar } from '../../../src/types.ts';
import { chartEvents } from '../../helpers/chart-events.ts';
import { numbers } from '../../helpers/numbers.ts';
import { differenceOf, drawnBy, inputsOf } from '../../helpers/same-values.ts';

const all: readonly Indicator[] = [...builtIn, correlation(['SPX']) as unknown as Indicator];

/** The other symbol has no bar for some of them. */
const others = {
  begin() {},
  settle() {},
  forget() {},
  at: (_: unknown, __: unknown, { bars }: { bars: readonly Bar[] }) =>
    bars.map((bar) => (bar.time % 7 ? { ...bar, close: bar.open + (bar.time % 11) } : null)),
} as unknown as OtherBars;

test.each(all.map((indicator) => [indicator.name, indicator] as const))(
  '%s: after everything that can happen it has the values of a calculation over all bars',
  (_, indicator) => {
    // As one of a page, of which nothing is known.
    const plain = {
      ...indicator,
      calculate: (...given: Parameters<Indicator['calculate']>) => indicator.calculate(...given),
    };
    let shown = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const pick = numbers(seed);
      const heard: [string[], string[]] = [[], []];
      let inputs = inputsOf(indicator, pick);
      const [live, full] = [indicator, plain].map(
        (each, i) => new ValuesNow(each, inputs, (cause) => void heard[i]!.push(String(cause)), others),
      ) as [ValuesNow, ValuesNow];
      const past: string[] = [];
      for (const { name, data, isSkipped } of chartEvents(seed, 70)) {
        past.push(isSkipped ? `(${name})` : name);
        if (pick(0, 19) === 0) {
          inputs = inputsOf(indicator, pick);
          for (const each of [live, full]) {
            each.setInputs(inputs);
          }
          past.push('other inputs');
        }
        for (const each of [live, full]) {
          each.update(data);
        }
        if (isSkipped) {
          continue;
        }
        const values = drawnBy(live, indicator);
        const said = (each: ValuesNow) => [each.failed, each.history, each.newest, each.unconfirmed];
        const difference = differenceOf(values, drawnBy(full, indicator));
        if (difference) {
          expect.fail(
            `seed ${seed}, ${JSON.stringify(inputs)}, ${data.bars.length} bars, after ${past.slice(-6).join(', ')}: ${difference}`,
          );
        }
        expect([said(live), heard[0]]).toEqual([said(full), heard[1]]);
        if (values && Object.values(values).some((list) => ![NaN, undefined].includes(list.at(-1) as number))) {
          shown++;
        }
      }
    }
    expect(shown).toBeGreaterThan(20);
  },
);

test('what these events say of the bars before the change is true', () => {
  for (let seed = 1; seed <= 6; seed++) {
    let before: readonly Bar[] = [];
    let said = 0;
    for (const {
      name,
      data: { bars, changedFrom },
    } of chartEvents(seed, 200)) {
      if (changedFrom !== undefined && changedFrom > 0) {
        said++;
        expect(changedFrom, name).toBeLessThanOrEqual(before.length);
        expect(
          bars.slice(0, changedFrom).every((bar, i) => bar === before[i]),
          name,
        ).toBe(true);
      }
      before = bars;
    }
    expect(said).toBeGreaterThan(100);
  }
});
