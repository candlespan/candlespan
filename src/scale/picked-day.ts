import { lastBefore } from '../time/periods.ts';
import type { PickInput } from './scale-in-use.ts';

/** The bar that a picked day begins with, null while none of the loaded ones had ended by then. */
export function pickedDay(since: string, { bars, complete, interval, timezone, fromSunday }: PickInput): number | null {
  const last = lastBefore(bars, since, interval, timezone, fromSunday);
  return last >= 0 ? last : complete && bars.length ? 0 : null;
}
