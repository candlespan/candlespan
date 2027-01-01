// The newest bar is worked out again with every price. What a trader sees then has to be what a chart shows that is opened at that moment.
import { expect, test } from 'vitest';
import { builtIn, correlation } from '../../../src/indicators.ts';
import { checkInputs, english, type Indicator, type InputValues } from '../../../src/indicators/define.ts';
import type { OtherBars } from '../../../src/indicators/other-bars.ts';
import { ValuesNow } from '../../../src/indicators/values-now.ts';
import type { Bar } from '../../../src/types.ts';
import { generateBars } from '../../helpers/bars.ts';
import { about } from '../../helpers/indicator-chart.ts';
import { numbers } from '../../helpers/numbers.ts';

const QUARTER = 900_000;
const whole = generateBars(420, { seed: 11, step: QUARTER });
const other = generateBars(420, { seed: 12, step: QUARTER });

/** A chart of 300 to 385 bars, step by step: prices of the open bar, its end, a corrected bar, and older ones that arrive. */
function* steps(): Generator<{ bars: readonly Bar[]; complete: boolean }> {
  const pick = numbers(20261229);
  let from = 60;
  for (let to = 365; to < 385; to++) {
    const open = whole[to]!;
    const closed = whole.slice(from, to);
    if (to === 375) {
      from = 0;
    }
    for (const close of [open.open, open.low + pick(0, 9) / 100, open.close]) {
      const [high, low] = [Math.max(open.open, close), Math.min(open.open, close)];
      yield { bars: [...closed, { ...open, close, high, low, volume: pick(0, 900) }], complete: from === 0 };
    }
    if (pick(0, 3) === 0) {
      yield {
        bars: [...closed.slice(0, -1), { ...closed.at(-1)!, close: closed.at(-1)!.low }, open],
        complete: from === 0,
      };
    }
    yield { bars: [...closed, { ...open, closed: true }], complete: from === 0 };
  }
}

/** The bars of the other symbol at the same times, its newest one with the price of this moment too. */
const others = (now: () => number) =>
  ({
    begin() {},
    settle() {},
    at: (_: unknown, __: unknown, { bars }: { bars: readonly Bar[] }) =>
      bars.map(({ time }, i) => ({
        ...other.find((each) => each.time === time)!,
        ...(i === bars.length - 1 && { close: now() }),
      })),
  }) as unknown as OtherBars;

const all: readonly Indicator[] = [...builtIn, correlation(['SPX']) as unknown as Indicator];

test.each(all.map((indicator) => [indicator.name, indicator] as const))(
  '%s: live, with each price, it is what a new chart shows',
  (_, indicator) => {
    const { values: inputs } = checkInputs(indicator, {}, english) as { values: InputValues };
    let price = 100;
    const newValues = (own: InputValues) =>
      new ValuesNow(
        indicator,
        own,
        (cause) => {
          throw cause;
        },
        others(() => price),
      );
    const live = newValues(inputs);
    let shown = 0;
    for (const { bars, complete } of steps()) {
      price += 0.25;
      const data = { ...about(complete), interval: '15m' as const, bars, waited: 0 };
      const fresh = newValues({ ...inputs });
      live.update(data);
      fresh.update(data);
      const now = live.read()!;
      expect(now).toEqual(fresh.read());
      if (Object.values(now).some((list) => !Number.isNaN(list.at(-1)))) {
        shown++;
      }
    }
    expect(shown).toBeGreaterThan(20);
  },
);
