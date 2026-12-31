// The highs and lows that the price has turned at.
import type { Bar } from '../types.ts';
import { defineLive } from './define-live.ts';
import { defineIndicator } from './define.ts';
import { BLUE, colorOf, lengthOf, ORANGE, PINK, TEAL, TREND, widthOf } from './parts.ts';
import { highest, lowest } from './windows.ts';

interface Turn {
  readonly at: number; // the bar
  readonly price: number;
}

/**
 * The turns of a price that is taken to rise or to fall at first. The last one is not certain yet: it is the furthest
 * price since the one before, and moves on with the price.
 */
function turnsOf(bars: readonly Bar[], startsUp: boolean, share: number): Turn[] {
  const turns: Turn[] = [];
  let isUp = startsUp;
  let furthest: Turn | undefined;
  bars.forEach(({ high, low }, at) => {
    const price = isUp ? high : low;
    if (!furthest || (isUp ? price > furthest.price : price < furthest.price)) {
      return void (furthest = { at, price });
    }
    const back = isUp ? low : high;
    if (Math.abs(furthest.price - back) < share * Math.abs(furthest.price) || back === furthest.price) {
      return;
    }
    turns.push(furthest);
    isUp = !isUp;
    furthest = { at, price: back };
  });
  return furthest ? [...turns, furthest] : turns;
}

const isSame = (one: Turn | undefined, other: Turn | undefined) => one?.at === other?.at && one?.price === other?.price;

/** The lines between highs and lows that are at least some percent apart. The last line can still change, and has its own color. */
export const zigzag = /* @__PURE__ */ defineIndicator({
  id: 'zigzag',
  name: 'Zig Zag',
  description: 'Lines between the larger turns',
  keywords: ['ZZ', 'swing high', 'swing low'],
  group: TREND,
  inputs: {
    deviation: { type: 'number', label: 'Smallest move, %', default: 5, min: 0.01, max: 90 },
    color: colorOf('Color', BLUE),
    lastColor: colorOf('Color of the last line', ORANGE),
    width: widthOf('Line width'),
  },
  warmup: () => 200,
  pane: 'main',
  plots: { value: { type: 'line', color: 'color', width: 'width' } },
  calculate(bars, { deviation }, { complete }) {
    const ways = [turnsOf(bars, true, deviation / 100), turnsOf(bars, false, deviation / 100)] as const;
    // Where history begins it is the way that turns first. Else nobody knows, but once both have the same turn they go on alike.
    const first = ([turn, next]: readonly Turn[]) => (turn && next ? turn.at : Infinity);
    const [one, other] = first(ways[0]) <= first(ways[1]) ? ways : [ways[1], ways[0]];
    let same = 0;
    while (same < one.length && isSame(one.at(-1 - same), other.at(-1 - same))) {
      same++;
    }
    // The first turn of a way can be hidden by a further price before the bars, unless a price before it was far enough from it.
    const way = ways.findIndex(({ length }) => length === same);
    const begin = ways[way]?.[0];
    const isFar = ({ high, low }: Bar) =>
      Math.abs(begin!.price - (way ? high : low)) >= (deviation / 100) * Math.abs(begin!.price);
    if (begin && !bars.slice(0, begin.at).some(isFar)) {
      same--;
    }
    const turns = complete ? one : one.slice(one.length - same);
    const values = bars.map(() => NaN);
    const colors = bars.map((): 'lastColor' | null => null);
    // One turn alone is only the furthest price so far.
    if (turns.length < 2) {
      return { value: { values, colors } };
    }
    const last = bars.length - 1;
    const sure = turns.at(-2)!.at;
    const ends = turns.at(-1)!.at < last ? [...turns, { at: last, price: bars[last]!.close }] : turns;
    ends.slice(1).forEach((end, i) => {
      const start = ends[i]!;
      for (let at = start.at; at <= end.at; at++) {
        values[at] = start.price + ((end.price - start.price) * (at - start.at)) / (end.at - start.at);
        if (at > sure) {
          colors[at] = 'lastColor';
        }
      }
    });
    return { value: { values, colors } };
  },
});

/** Williams' fractals: a high above those of the bars on both sides, and a low below them. Known only when the bars after it are there. */
export const fractals = /* @__PURE__ */ defineLive(
  {
    id: 'fractals',
    name: 'Fractals',
    description: 'Highs and lows between lower and higher ones',
    keywords: ['Bill Williams', 'swing high', 'swing low', 'pivot high', 'pivot low'],
    group: TREND,
    inputs: {
      length: lengthOf('Bars on each side', 2),
      highColor: colorOf('High color', TEAL),
      lowColor: colorOf('Low color', PINK),
    },
    warmup: ({ length }) => 2 * length,
    pane: 'main',
    plots: {
      high: { type: 'mark', color: 'highColor', place: 'above', back: 'length' },
      low: { type: 'mark', color: 'lowColor', place: 'below', back: 'length' },
    },
    calculate(bars, { length }) {
      const [highs, lows] = [bars.map(({ high }) => high), bars.map(({ low }) => low)];
      const [top, bottom] = [highest(highs, length), lowest(lows, length)];
      /** `extremes` at a bar are those of the `length` bars that end there: here the ones after the middle and the ones before it. */
      const marks = (prices: number[], extremes: number[], sign: 1 | -1, letter: string) =>
        bars.map((_, i) => {
          const middle = sign * (prices[i - length] ?? NaN);
          return middle > sign * extremes[i]! && middle > sign * (extremes[i - length - 1] ?? NaN) ? letter : null;
        });
      return { high: marks(highs, top, 1, 'H'), low: marks(lows, bottom, -1, 'L') };
    },
  },
  ({ length }) => ({ before: 2 * length }),
);
