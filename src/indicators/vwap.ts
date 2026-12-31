import type { Bar } from '../types.ts';
import { barsOfDay, beginningsOfDays } from './days.ts';
import { defineLive } from './define-live.ts';
import type { About } from './define.ts';
import type { Memory } from './memory.ts';
import { colorOf, PURPLE, VOLUME, widthOf } from './parts.ts';
import { volumesOf } from './traded.ts';

function averagePrice(memory: Memory, bars: readonly Bar[], about: About): number[] {
  const begins = beginningsOfDays(memory, bars, about);
  const volumes = volumesOf(memory, 'VWAP', bars);
  // The first day may have begun before the first bar that is loaded.
  const start = about.complete ? 0 : NaN;
  const own = memory.keep({ money: start, amount: start });
  return bars.map(({ high, low, close }, i) => {
    if (begins[i]) {
      own.money = own.amount = 0;
    }
    // Without the volume of a bar nobody knows the rest of the day.
    own.money += ((high + low + close) / 3) * volumes[i]!;
    own.amount += volumes[i]!;
    return own.money / own.amount;
  });
}

/** The volume weighted average price: what was paid on average since the trading day opened. */
export const vwap = /* @__PURE__ */ defineLive({
  id: 'vwap',
  name: 'VWAP',
  description: 'Volume weighted average price',
  keywords: ['session VWAP'],
  group: VOLUME,
  inputs: { color: colorOf('Color', PURPLE), width: widthOf('Line width') },
  warmup: (_, about) => barsOfDay(about),
  pane: 'main',
  plots: { value: { type: 'line', color: 'color', width: 'width' } },
  calculate: (bars, _, about, memory) => ({ value: averagePrice(memory, bars, about) }),
});
