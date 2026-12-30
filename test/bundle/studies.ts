import { defineIndicator, ema, indicators, macd, rsi, sma } from '@candlespan/indicators';

const myAverage = defineIndicator({
  id: 'mine',
  name: 'my-average',
  inputs: { color: { type: 'color', label: 'Color', default: '#e0a030' } },
  warmup: () => 0,
  pane: 'main',
  plots: { value: { type: 'line', color: 'color' } },
  calculate: (bars) => ({ value: bars.map(({ high, low }) => (high + low) / 2) }),
});

export const studies = indicators({ available: [sma, ema, rsi, macd, myAverage] });
