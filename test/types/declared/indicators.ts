import { defineIndicator, indicators, rsi, sma } from '../../../src/indicators.ts';
import { indicatorSets } from '../../../src/indicators/sets.ts';
import { volumeStudies } from '../../../src/indicators/volume-studies.ts';

export const change = defineIndicator({
  id: 'change',
  name: 'Change',
  pane: 'own',
  range: undefined,
  levels: undefined,
  decimals: undefined,
  inputs: { color: { type: 'color', label: 'Color', default: '#3b82f6' } },
  warmup: () => 0,
  plots: { value: { type: 'line', color: 'color' } },
  calculate: (bars) => ({ value: bars.map((bar) => bar.close - bar.open) }),
});
export const studies = indicators({ available: [sma, rsi, change] });
export const withSets = indicators({
  available: [sma, rsi],
  sets: indicatorSets({
    storage: null,
    available: [{ id: 'trend', name: 'Trend', active: [{ id: 'sma', inputs: { length: 50 } }] }],
  }),
});
export const profile = volumeStudies({ initial: [{ id: 'visible', inputs: { side: 'left' } }] });
