import { expect, test } from 'vitest';
import { checkAnswer } from '../../../src/indicators/answer.ts';
import { carry, fitOf, type Answered } from '../../../src/indicators/carry.ts';
import type { Bar } from '../../../src/types.ts';
import { bar } from '../../helpers/bars.ts';
import { windowSum } from '../../helpers/fake-later.ts';
import { numbers } from '../../helpers/numbers.ts';

interface Market {
  readonly bars: readonly Bar[];
  readonly complete: boolean;
}
type Random = ReturnType<typeof numbers>;

const newBar = (time: number, pick: Random): Bar => ({ ...bar(time, pick(10, 99)), volume: pick(0, 900) });
const correct = (bar: Bar, pick: Random): Bar =>
  pick(0, 1) ? { ...bar, volume: pick(0, 900) } : { ...bar, close: pick(10, 99) };
const put = (bars: readonly Bar[], i: number, bar: Bar) => bars.map((other, at) => (at === i ? bar : other));

function next({ bars, complete }: Market, pick: Random): Market {
  const last = bars.length - 1;
  const [oldest, newest] = [bars[0]!, bars[last]!];
  switch (pick(0, 8)) {
    // Prices come most often.
    case 0:
    case 8:
      return { bars: put(bars, last, correct(bar(newest.time, newest.close), pick)), complete };
    case 1:
      return { bars: [...bars, newBar(newest.time + 1, pick)], complete };
    case 2: {
      const at = pick(0, Math.max(0, last - 1));
      return { bars: put(bars, at, correct(bars[at]!, pick)), complete };
    }
    case 3: {
      const count = pick(1, 6);
      return {
        bars: [...Array.from({ length: count }, (_, i) => newBar(oldest.time - count + i, pick)), ...bars],
        complete,
      };
    }
    case 4:
      return { bars: bars.slice(Math.min(last, pick(1, 3))), complete: false };
    case 5:
      // As `reload()` does: the same bars in other objects.
      return { bars: bars.map((bar) => ({ ...bar })), complete: !complete };
    case 6:
      return { bars: put(bars, last, { ...newest, closed: true }), complete };
    default: {
      const gone = pick(1, Math.max(1, last - 1));
      return { bars: bars.filter((_, i) => i !== gone || i === last), complete };
    }
  }
}

/** What a run over all of these bars gives. */
function answerOf({ bars, complete }: Market, length: number): Answered {
  const answer = checkAnswer(
    windowSum({ bars, inputs: { length } }),
    { bars: bars.length, known: 0, complete },
    { inputs: {}, plots: { value: { type: 'columns' } } },
  );
  if (answer.type !== 'values') {
    throw new Error(`Got ${answer.type}`);
  }
  return { bars, complete, warmup: answer.warmup, values: answer.lists };
}

test('12,000 random steps: every value on a closed bar equals that of a fresh run over the bars of now', () => {
  const wrong: string[] = [];
  let [compared, late] = [0, 0];
  for (let seed = 1; seed <= 200; seed++) {
    const pick = numbers(seed);
    const length = pick(1, 5);
    const markets: Market[] = [
      { bars: Array.from({ length: pick(1, 12) }, (_, i) => newBar(i, pick)), complete: pick(0, 1) === 1 },
    ];
    let answered: Answered | undefined;
    for (let step = 1; step <= 60; step++) {
      // The answer of a run that began up to 5 steps ago.
      if (pick(0, 1)) {
        answered = answerOf(markets[Math.max(0, markets.length - pick(1, 6))]!, length);
      }
      const now = next(markets.at(-1)!, pick);
      markets.push(now);
      if (!answered) {
        continue;
      }

      const run = answered.bars;
      const { bars, complete } = now;
      const fit = fitOf(run, bars);
      const [sure, all] = [false, true].map(
        (late) => carry(answered!, fit, { bars: bars.length, complete }, late).value!,
      );
      const fresh = answerOf(now, length).values.value!;
      bars.forEach((bar, i) => {
        const value = all![i]!;
        let isRight: boolean;
        if (Object.is(sure![i], value)) {
          if (Number.isNaN(value)) {
            return;
          }
          compared++;
          isRight = value === fresh[i];
        } else {
          // Only the newest bar of the run may have changed since, and nothing before it.
          late++;
          const before = { bars: [...bars.slice(0, i), run.at(-1)!], complete };
          isRight =
            Number.isNaN(sure![i]) &&
            bar.time === run.at(-1)!.time &&
            value === answerOf(before, length).values.value![i];
        }
        // The first bars have none, unless history begins with them.
        if (!isRight || (!complete && i < length - 1)) {
          wrong.push(`seed ${seed}, step ${step}, bar ${i}`);
        }
      });
    }
  }
  expect(wrong.slice(0, 5)).toEqual([]);
  expect(compared).toBeGreaterThan(30_000);
  expect(late).toBeGreaterThan(2_000);
});
