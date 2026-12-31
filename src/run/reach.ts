import { lastChange } from './again.ts';
import type { ScriptBar } from './script-bar.ts';
import { beginsAt, type Uses } from './uses.ts';
import type { Walked } from './walk.ts';

export interface History {
  /** Nothing is older than the first bar. */
  readonly complete: boolean;
  /** No older bars will come, whatever is asked for. */
  readonly last: boolean;
  /** Of an answer before, over the same first bar. null: it has to be measured. */
  readonly warmup: number | null;
}
type Values = Extract<Walked, { values: object }>;
export type Reached =
  | Extract<Walked, { problem: object }>
  /** So many of the first bars are not certain. `cut`: where the script began. */
  | (Values & { readonly warmup: number; readonly cut: number })
  | { readonly more: number };

const STARTS = 16;
/** About what a screen shows. So many bars have to be certain. */
const SHOWN = 500;

/**
 * How far back a script sees. It keeps what it wants in variables of its own, so nobody but another run that begins later can tell.
 * `run` walks over the bars from the given one on. This is 17 walks that cost as much as 13, or one if there is nothing to find out.
 */
export function reach(
  run: (from: number) => Walked,
  bars: readonly ScriptBar[],
  { unit, volume }: Uses,
  { complete, last, warmup }: History,
): Reached {
  const count = bars.length;
  const ask = (more: number) => ({ more: Math.ceil(more / 1000) * 1000 });
  // The high of a day that has only been seen in part is wrong and looks right.
  const cut = complete || !unit ? 0 : beginsAt(bars, 1, unit);
  if (cut < 0) {
    return ask(2 * count);
  }
  const full = run(cut);
  if ('problem' in full) {
    return full;
  }
  // Should there be older bars after a reload of the chart, no value is certain any more.
  if (complete) {
    return { ...full, warmup: count, cut };
  }
  if (full.all) {
    return ask(2 * count);
  }
  const lacksVolume = volume && bars.every((bar) => Number.isNaN(bar.volume));
  const hasValue = Object.values(full.values).some((list) =>
    list.some((value) => value !== null && !Number.isNaN(value)),
  );
  if (full.waits && !lacksVolume && !(last && hasValue)) {
    return ask(2 * count);
  }
  if (warmup !== null) {
    return { ...full, warmup, cut };
  }

  let far = 0;
  let before = -1;
  for (let k = 1; k <= STARTS; k++) {
    const even = cut + Math.round((k * (count - cut)) / (2 * STARTS));
    const from = unit ? beginsAt(bars, even, unit) : even;
    if (from < 0 || from - cut > 0.6 * (count - cut)) {
      break;
    }
    if (from === before) {
      continue;
    }
    before = from;
    const part = run(from);
    if ('problem' in part) {
      return part;
    }
    const at = lastChange(full.values, part.values, from);
    // They do not agree before the end, so nobody knows whether they ever do.
    if (at - from >= 0.9 * (count - from)) {
      return ask(2 * count);
    }
    far = Math.max(far, at - from + 1);
  }
  if (before < 0) {
    return ask(2 * count);
  }
  const found = cut + 2 * far;
  if (found >= count || (!last && found + SHOWN > count)) {
    return ask(Math.max(found + SHOWN, count + 1));
  }
  return { ...full, warmup: found, cut };
}
