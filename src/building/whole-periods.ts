import { checkBars } from '../data/bars.ts';
import { NewerPage } from '../data/history-source.ts';
import { intervalMs } from '../interval.ts';
import type { Bar, Interval } from '../types.ts';
import type { BarFeed } from './bar-feed.ts';

const MAX_BARS = 5000;
const MAX_REQUESTS = 20;

type Request = Parameters<BarFeed['getBars']>[0];

/**
 * The newest small bars older than `before`, from the first one of a whole period on. Empty means history ended.
 * An invalid answer comes back as it is, for the loader to report. Throws when the feed ignores `before`.
 * `startOf` gives the start of the period that contains a time, or null outside every session. `opens` is the moment at which
 * that period opens: a day has a date for its start. They begin before the period of the small bar at `unsure`, if that can be reached.
 */
export async function wholePeriods(
  feed: Pick<BarFeed, 'getBars'>,
  source: Interval,
  { symbol, interval, before, limit }: Request,
  startOf: (time: number) => number | null,
  signal: AbortSignal,
  opens = (start: number) => start,
  unsure = Infinity,
): Promise<readonly Bar[]> {
  const ratio = intervalMs(interval) / intervalMs(source);
  // Two periods, because the older one may be incomplete.
  const size = Math.max(Math.min(limit * ratio, MAX_BARS), 2 * ratio);
  const reach = unsure === Infinity ? unsure : opens(startOf(unsure)!);
  let bars: Bar[] = [];
  for (let request = 0; request < MAX_REQUESTS; request++) {
    const end = bars[0]?.time ?? (before === undefined ? before : opens(before));
    const answer = await feed.getBars({ symbol, interval: source, limit: size, before: end }, signal);
    signal.throwIfAborted();
    if (checkBars(answer) !== null) {
      return answer;
    }
    const page = end === undefined ? answer : answer.filter((bar) => bar.time < end);
    // Without this the oldest period would look whole, as at the start of history.
    if (!page.length && answer.some((bar) => bar.time !== end)) {
      throw new NewerPage();
    }
    bars = [...page, ...bars];
    const inside = bars.filter((bar) => startOf(bar.time) !== null);
    if (!page.length) {
      return inside;
    }
    // Every small bar since the oldest one is here, so only a period that started before that one can miss some.
    const whole = inside.filter((bar) => opens(startOf(bar.time)!) >= bars[0]!.time);
    if (whole.length && (whole[0]!.time < reach || request === MAX_REQUESTS - 1)) {
      return whole;
    }
  }
  // An empty page would end history, and an incomplete bar would be wrong.
  throw new Error(`No whole ${interval} bar in ${MAX_REQUESTS} requests for ${source} bars`);
}
