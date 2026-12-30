import type { Bar } from '@candlespan/core';
import { defineIndicator } from '@candlespan/indicators';

/** An indicator of your own, with marks: each high and each low that stands out. The chart draws it, and its settings need no code of yours. */
export const turns = defineIndicator({
  id: 'turns', // stored with the chart of a trader, so never change it
  name: 'Turns',
  description: 'Highs and lows that stand out',
  group: 'Acme', // its heading in the menu
  icon: 'M3 17l5-9 4 6 4-9 5 8', // the path of an SVG of 24 by 24
  keywords: ['swing', 'pivot'], // the search finds these too
  inputs: {
    length: { type: 'integer', label: 'Bars on each side', default: 8, min: 1, max: 100 },
    high: { type: 'color', label: 'High', default: '#e5484d' },
    low: { type: 'color', label: 'Low', default: '#30a46c' },
  },
  warmup: ({ length }) => 2 * length,
  pane: 'main',
  plots: {
    // Nobody knows a turn before some bars have followed it. `back` draws it where it was, and the legend says that it came later.
    high: { type: 'mark', color: 'high', place: 'above', back: 'length' },
    low: { type: 'mark', color: 'low', place: 'below', back: 'length' },
  },
  calculate(bars, { length }) {
    /** Whether no bar near `turn` is beyond it. `length` bars after it have to be known. */
    const standsOut = (turn: number, isBeyond: (bar: Bar) => boolean) =>
      turn >= length && !bars.slice(turn - length, turn + length + 1).some(isBeyond);
    return {
      // A text for each bar that gets a mark, and null for all others.
      high: bars.map((_, i) => (standsOut(i - length, (bar) => bar.high > bars[i - length]!.high) ? 'High' : null)),
      low: bars.map((_, i) => (standsOut(i - length, (bar) => bar.low < bars[i - length]!.low) ? 'Low' : null)),
    };
  },
});
