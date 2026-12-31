import type { Bar } from '../types.ts';
import { defineLive } from './define-live.ts';
import type { Memory } from './memory.ts';
import { BLUE, closesOf, colorOf, lengthOf, TEAL, VOLUME, widthOf } from './parts.ts';
import { moves } from './stages.ts';

/** NaN for a bar without one. While no bar has one there is no result: a line that never comes would say nothing. */
export function volumesOf(memory: Memory, name: string, bars: readonly Bar[]): number[] {
  const own = memory.keep({ hasSome: false });
  const volumes = bars.map(({ volume = NaN }) => (volume >= 0 ? volume : NaN));
  own.hasSome ||= !volumes.every(Number.isNaN);
  if (own.hasSome) {
    memory.flaw = null;
  } else if (bars.length) {
    memory.flaw = `${name} needs the volume of the bars`;
  }
  return volumes;
}

/** A bar without a volume is a gap and no end: only the moves of such a sum mean something. */
export function sumOf(memory: Memory, flows: readonly number[]): number[] {
  const own = memory.keep({ sum: 0 });
  return flows.map((flow) => (Number.isNaN(flow) ? NaN : (own.sum += flow)));
}

/** Granville's on-balance volume: added when the close is higher than the one before, taken off when it is lower. */
export const obv = /* @__PURE__ */ defineLive({
  id: 'obv',
  name: 'OBV',
  description: 'On-balance volume',
  keywords: ['Granville'],
  group: VOLUME,
  inputs: { color: colorOf('Color', BLUE), width: widthOf('Line width') },
  warmup: () => 0,
  pane: 'own',
  decimals: 0,
  plots: { value: { type: 'line', color: 'color', width: 'width' } },
  calculate(bars, _, __, memory) {
    const volumes = volumesOf(memory, 'OBV', bars);
    // The first bar has no move.
    return {
      value: sumOf(
        memory,
        moves(memory, closesOf(bars)).map((move, i) => Math.sign(move || 0) * volumes[i]!),
      ),
    };
  },
});

/** The money flow index of Quong and Soudack: the share of the money that was traded at rising prices. */
export const mfi = /* @__PURE__ */ defineLive(
  {
    id: 'mfi',
    name: 'MFI',
    description: 'Money flow index',
    keywords: ['volume RSI'],
    group: VOLUME,
    inputs: { length: lengthOf('Length', 14), color: colorOf('Color', TEAL), width: widthOf('Line width') },
    warmup: ({ length }) => length,
    pane: 'own',
    range: { min: 0, max: 100 },
    levels: [20, 80],
    decimals: 1,
    plots: { value: { type: 'line', color: 'color', width: 'width' } },
    calculate(bars, { length }, _, memory) {
      const volumes = volumesOf(memory, 'MFI', bars);
      const prices = bars.map(({ high, low, close }) => (high + low + close) / 3);
      return {
        value: bars.map((_, i) => {
          if (i < length) {
            return NaN;
          }
          let [rising, falling] = [0, 0];
          for (let each = i - length + 1; each <= i; each++) {
            const move = prices[each]! - prices[each - 1]!;
            const money = prices[each]! * volumes[each]!;
            if (move > 0) {
              rising += money;
            } else if (move < 0) {
              falling += money;
            }
            // Without its volume nobody knows this window.
            else if (Number.isNaN(money)) {
              return NaN;
            }
          }
          return rising + falling === 0 ? 50 : (100 * rising) / (rising + falling);
        }),
      };
    },
  },
  ({ length }) => ({ before: length }),
);
