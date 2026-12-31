import { isInterval } from '../interval.ts';
import { ownValue } from '../json.ts';
import type { LastView } from '../types.ts';

/** A place that was stored, as a text or as what came out of one. Null: it cannot be used. */
export function placeIn(stored: unknown): LastView | null {
  let value = stored;
  try {
    if (typeof stored === 'string') {
      value = JSON.parse(stored);
    }
  } catch {
    return null;
  }
  const [symbol, interval, barWidth] = ['symbol', 'interval', 'barWidth'].map((name) => ownValue(value, name));
  if (typeof symbol !== 'string' || !symbol || !isInterval(interval)) {
    return null;
  }
  return { symbol, interval, ...(typeof barWidth === 'number' && barWidth > 0 && { barWidth }) };
}
