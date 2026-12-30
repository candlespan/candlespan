import { simpleAverage } from './averages.ts';
import { defineLive } from './define-live.ts';
import { AVERAGES, BLUE, closesOf, colorOf, lengthOf, MOMENTUM, ORANGE, PURPLE, text, widthOf } from './parts.ts';
import { exponential, strength } from './running.ts';
import { beginningAt } from './stages.ts';

/** The mean of the last closes. */
export const sma = /* @__PURE__ */ defineLive(
  {
    id: 'sma',
    name: 'SMA',
    description: 'Simple moving average',
    keywords: ['MA', 'mean'],
    group: AVERAGES,
    inputs: { length: lengthOf('Length', 20), color: colorOf('Color', ORANGE), width: widthOf('Line width') },
    warmup: ({ length }) => length - 1,
    pane: 'main',
    plots: { value: { type: 'line', color: 'color', width: 'width' } },
    calculate: (bars, { length }) => ({ value: simpleAverage(closesOf(bars), length) }),
  },
  ({ length }) => ({ before: length - 1, block: length }),
);

/** An average in which newer closes count more. */
export const ema = /* @__PURE__ */ defineLive({
  id: 'ema',
  name: 'EMA',
  description: 'Exponential moving average',
  keywords: ['MA'],
  group: AVERAGES,
  inputs: { length: lengthOf('Length', 20), color: colorOf('Color', BLUE), width: widthOf('Line width') },
  warmup: ({ length }) => 8 * length,
  pane: 'main',
  plots: { value: { type: 'line', color: 'color', width: 'width' } },
  calculate: (bars, { length }, _, memory) => ({ value: exponential(memory, closesOf(bars), length) }),
});

/** Wilder's relative strength index: the share of the gains in all moves. */
export const rsi = /* @__PURE__ */ defineLive({
  id: 'rsi',
  name: 'RSI',
  description: 'Relative strength index',
  keywords: ['Wilder'],
  group: MOMENTUM,
  inputs: { length: lengthOf('Length', 14), color: colorOf('Color', PURPLE), width: widthOf('Line width') },
  warmup: ({ length }) => 12 * length,
  pane: 'own',
  range: { min: 0, max: 100 },
  levels: [30, 70],
  decimals: 1,
  plots: { value: { type: 'line', color: 'color', width: 'width' } },
  calculate: (bars, { length }, { complete }, memory) => ({
    value: strength(memory, closesOf(bars), length, complete),
  }),
});

/** The distance between a fast and a slow EMA, the EMA of that as its signal, and the distance of the two as columns. */
export const macd = /* @__PURE__ */ defineLive({
  id: 'macd',
  name: 'MACD',
  description: 'Moving average convergence divergence',
  keywords: ['Appel'],
  group: MOMENTUM,
  inputs: {
    fast: lengthOf('Fast length', 12),
    slow: lengthOf('Slow length', 26),
    signal: lengthOf('Signal length', 9),
    macdColor: colorOf('MACD color', BLUE),
    macdWidth: widthOf('MACD line width'),
    signalColor: colorOf('Signal color', ORANGE),
    signalWidth: widthOf('Signal line width'),
  },
  validate: ({ fast, slow }) => (fast < slow ? null : text('The fast length has to be below the slow one')),
  warmup: ({ slow, signal }) => 8 * slow + 5 * signal,
  pane: 'own',
  plots: {
    histogram: { type: 'columns' },
    macd: { type: 'line', color: 'macdColor', width: 'macdWidth' },
    signal: { type: 'line', color: 'signalColor', width: 'signalWidth' },
  },
  calculate(bars, { fast, slow, signal: length }, _, memory) {
    const closes = closesOf(bars);
    const lagging = exponential(memory, closes, slow);
    const line = exponential(memory, closes, fast).map((value, i) => value - lagging[i]!);
    const signal = beginningAt(memory, slow - 1, line, (known) => exponential(memory, known, length));
    return { macd: line, signal, histogram: line.map((value, i) => value - signal[i]!) };
  },
});
