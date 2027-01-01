import type { AroundScripts, ServerScript } from './study-server.ts';

/** As a store has it: the text without its types, and what it says about itself. */
export const madeUpServerScript: ServerScript = {
  id: 'pace',
  name: 'Pace',
  version: '1',
  program: {
    format: 1,
    version: 1,
    code: `const { script } = require('@candlespan/scripts/sdk')
exports.default = script({
  name: 'Pace',
  inputs: {
    length: { type: 'integer', label: 'Length', default: 10, min: 1, max: 100 },
    line: { type: 'color', label: 'Line', default: '#3b82f6' },
  },
  pane: 'own',
  plots: { pace: { type: 'line', color: 'line' } },
  start({ length }) {
    const closes = []
    return ({ close }) => {
      closes.push(close)
      return { pace: closes.length > length ? close - closes.at(-1 - length) : null }
    }
  },
})`,
    definition: {
      inputs: {
        length: { type: 'integer', label: 'Length', default: 10, min: 1, max: 100 },
        line: { type: 'color', label: 'Line', default: '#3b82f6' },
      },
      pane: 'own',
      plots: { pace: { type: 'line', color: 'line' } },
    },
  },
};

const MINUTE = 60_000;

/** 500 minutes of a market that does not exist, for everybody. */
export const madeUpBars: AroundScripts['barsOf'] = (_, symbol, interval) => {
  if (symbol !== 'ACME' || interval !== '1m') {
    return null;
  }
  const bars = Array.from({ length: 500 }, (_, i) => {
    const [open, close] = [i, i + 1].map((at) => Math.round((100 + 5 * Math.sin(at / 20)) * 100) / 100) as [
      number,
      number,
    ];
    return {
      time: 1_700_000_040_000 + i * MINUTE,
      open,
      close,
      high: Math.max(open, close) + 0.05,
      low: Math.min(open, close) - 0.05,
      volume: 100 + i,
    };
  });
  return { symbol: { id: 'ACME', name: 'ACME', tickSize: 0.01, timezone: 'UTC', intervals: ['1m'] }, interval, bars };
};
