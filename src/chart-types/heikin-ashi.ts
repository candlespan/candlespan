import type { TypeLayer } from './define.ts';
import type { Bar } from '../types.ts';
import { drawCandle, type Prices } from './candle.ts';
import { defineChartType, type ChartTypeDefinition } from './define.ts';

/** Marks a text for the test that looks for missing translations. The chart translates it when it shows it. */
const text = (english: string) => english;

/** An error in the first open halves with every bar, so after so many of them it is 2^-64 of a candle. */
export const WARMUP = 64;

/**
 * Of the bars `from` to `to`. Exact up to bar WARMUP, then right to 2^-WARMUP of a candle. Each one goes by the WARMUP
 * bars before it and by nothing else. With one start for all, the last digit would depend on where the view begins, and
 * in a market that stands still this digit decides between up and down.
 */
export function averagesOf(bars: readonly Bar[], from: number, to: number): Prices[] {
  const start = Math.max(0, from - WARMUP);
  const closes = bars.slice(start, to + 1).map(({ open, high, low, close }) => (open + high + low + close) / 4);
  return bars.slice(from, to + 1).map((bar, i) => {
    const at = from + i;
    const first = Math.max(0, at - WARMUP);
    let open = (bars[first]!.open + bars[first]!.close) / 2;
    for (let before = first; before < at; before++) {
      open = (open + closes[before - start]!) / 2;
    }
    const close = closes[at - start]!;
    return { open, high: Math.max(bar.high, open, close), low: Math.min(bar.low, open, close), close };
  });
}

/** Calculated anew in every frame, so an older page, a corrected bar and a live price need no code. */
function averagesLayer(): TypeLayer {
  let bars: readonly Bar[] = [];
  // The averages of the bars before it will still change when older ones arrive. One that looks right now would move then.
  let first = 0;
  let missing = false;
  return {
    history: WARMUP,
    update(data) {
      bars = data.bars;
      first = data.complete ? 0 : WARMUP;
    },
    range(from, to) {
      const shown = averagesOf(bars, Math.max(from, first), to);
      if (!shown.length) {
        return null;
      }
      return {
        min: shown.reduce((min, { low }) => Math.min(min, low), Infinity),
        max: shown.reduce((max, { high }) => Math.max(max, high), -Infinity),
      };
    },
    draw(painter, frame) {
      const { up, down } = frame.theme;
      const from = Math.max(frame.from, first);
      missing = from > frame.from;
      for (const [i, each] of averagesOf(bars, from, frame.to).entries()) {
        drawCandle(painter, frame, from + i, each, each.close >= each.open ? up : down);
      }
    },
    // So nobody takes the gap for one in the prices.
    legend: () => (missing ? { key: 'loading', label: text('Loading older prices'), values: [], always: true } : null),
  };
}

export const heikinAshi: ChartTypeDefinition<'heikin-ashi'> = /* @__PURE__ */ defineChartType({
  id: 'heikin-ashi',
  name: text('Heikin-Ashi'),
  icon: 'M5 14h4v5H5zM10 9.5h4v6h-4zM15 5h4v6h-4z',
  derived: true,
  layer: averagesLayer,
});
