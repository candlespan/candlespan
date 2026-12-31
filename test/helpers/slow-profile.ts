import type { Bar } from '../../src/types.ts';

/** The volume of each row, counted tick by tick as somebody would do it by hand. */
export function slowRows(bars: readonly Bar[], tickSize: number, rows: number): number[] {
  const ticks = (price: number) => Math.round(price / tickSize);
  const low = Math.min(...bars.map((bar) => ticks(bar.low)));
  const high = Math.max(...bars.map((bar) => ticks(bar.high)));
  const size = Math.ceil((high - low + 1) / rows);
  const amounts = Array<number>(Math.ceil((high - low + 1) / size)).fill(0);
  for (const { volume = 0, ...bar } of bars) {
    const [from, to] = [ticks(bar.low), ticks(bar.high)];
    for (let tick = from; tick <= to; tick++) {
      amounts[Math.floor((tick - low) / size)]! += volume / (to - from + 1);
    }
  }
  return amounts;
}
