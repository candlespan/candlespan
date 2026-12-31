import type { OtherSymbols } from '../other-rules.ts';
import type { Bar } from '../types.ts';

type Layout = Pick<Parameters<OtherSymbols['drawn']>[0], 'view' | 'width' | 'visible'>;

/**
 * What other symbols are asked for: `view` is the first visible bar, or that so many bars before it as `history` says, and
 * `ask` at least half a screen before it. Both not later than `base`. Null without a visible bar.
 */
export function neededTimes(
  { view, width, visible }: Layout,
  bars: readonly Bar[],
  base: number | null,
  history = 0,
): { readonly view: number; readonly ask: number } | null {
  if (!visible) {
    return null;
  }
  const spare = Math.ceil(width / view.barWidth / 2);
  const timeAt = (index: number) => Math.min(bars[Math.max(0, Math.floor(index))]!.time, base ?? Infinity);
  return { view: timeAt(visible.from - history), ask: timeAt(visible.from - Math.max(spare, history)) };
}
