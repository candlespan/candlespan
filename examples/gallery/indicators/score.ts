import { defineIndicator } from '@candlespan/indicators';

/** One more of your own, below the candles. */
export const score = defineIndicator({
  id: 'acme/score',
  name: 'Acme Score',
  description: 'How one-sided the last bars were',
  group: 'Acme',
  icon: 'M4 17a8 8 0 1 1 16 0M12 17l4-6',
  keywords: ['strength', 'trend'],
  inputs: {
    length: { type: 'integer', label: 'Length', default: 20, min: 2, max: 200 },
    color: { type: 'color', label: 'Color', default: '#8a6fe8' },
  },
  warmup: ({ length }) => length - 1,
  pane: 'own',
  range: { min: -100, max: 100 },
  levels: [0],
  plots: { score: { type: 'line', color: 'color' } },
  calculate: (bars, { length }) => ({
    score: bars.map((_, i) => {
      const last = bars.slice(Math.max(0, i - length + 1), i + 1);
      const moved = last.reduce((sum, { open, close }) => sum + close - open, 0);
      const range = last.reduce((sum, { high, low }) => sum + high - low, 0);
      return last.length < length ? NaN : range && (100 * moved) / range;
    }),
  }),
});
