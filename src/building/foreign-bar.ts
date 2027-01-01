import type { Bar } from '../types.ts';

/**
 * Volume is optional, so a bad one must not break the chart. A `closed` of the datafeed may mean something else than ours.
 * Everything else is left for the loader to check.
 */
export function foreignBar(bar: Bar): Bar {
  if (typeof bar !== 'object' || bar === null) {
    return bar;
  }
  const { time, open, high, low, close, volume } = bar;
  const own: Bar = { time, open, high, low, close };
  if (Number.isFinite(volume)) {
    own.volume = volume;
  }
  return own;
}
