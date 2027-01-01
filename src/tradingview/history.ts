import { checkBars, mergeBars } from '../data/bars.ts';
import { intervalMs, isCalendarInterval } from '../interval.ts';
import type { Bar, Interval } from '../types.ts';
import { foreignBar } from '../building/foreign-bar.ts';
import { foreignCall } from './foreign-call.ts';
import type { ForeignDatafeed, ForeignHistoryMeta, ForeignPeriod, ForeignSymbol } from './foreign-types.ts';
import { toResolution } from './resolution.ts';
import { parseSession } from './session.ts';

const DAY = 86_400_000;
const RETRIES = 8;
// No market stays closed this long, so an empty window shorter than this says nothing about older history.
const LONGEST_CLOSE = 14 * DAY;
const MAX_RESTS = 20;
// Daily bars have the date of their trading day. The earliest one begins at 17:00 on the day before in Auckland, which is
// 04:00 UTC, so after the date of a bar no other one begins for so long.
const EARLIEST = 4 * 3_600_000;

/** The newest bars older than `before`, or the latest ones. Empty means there is no older history. */
export async function fetchHistory(
  feed: ForeignDatafeed,
  symbol: ForeignSymbol,
  { interval, before, limit }: { interval: Interval; before?: number; limit: number },
  signal: AbortSignal,
): Promise<Bar[]> {
  const step = intervalMs(interval);
  const asked = Date.now();
  const ask = (period: ForeignPeriod) =>
    foreignCall<[Bar[], ForeignHistoryMeta?]>(signal, (resolve, reject) =>
      feed.getBars(symbol, toResolution(interval), period, (...answer) => resolve(answer), reject),
    );
  const isOlder = (bar: Bar) => !(typeof bar?.time === 'number' && bar.time >= (before ?? Infinity));
  // The clock of the device may be slow. Nothing has traded in the future, so only a server that refuses wide windows
  // limits this: the window gets at most twice as wide.
  const ahead = before === undefined ? Math.min(limit * step, DAY) : 0;
  // A step ahead of now, so the open bar is inside also when its trading day is ahead of UTC.
  let to = before ?? asked + step + ahead;
  // Two more bars for the newest page: a server that answers with the oldest `limit` bars of a window would end right at
  // the time of a slow clock, and its answer would look complete.
  let range = limit * step + ahead + (before === undefined ? 2 * step : 0);
  let end = to; // nothing has traded between it and the end of the first window
  let lag = 0; // how far bars have proven the clock of the device to be behind

  const calendar = isCalendarInterval(interval)
    ? null
    : // Stryker disable next-line StringLiteral: every text that is no session gives the same null as the empty one
      parseSession(symbol.session ?? '', symbol.corrections, symbol.timezone);
  // A bar outside of every session, as one from 9:00 on for a session from 9:30, is not of the session before the break.
  const hasNewSession = (last: number, until: number) => !!calendar?.find(last) && calendar.startsBetween(last, until);

  /**
   * A server may cut a long answer at its end, and nothing in the answer says so. So when it ends early, the rest is
   * asked for until there is none. A bar that has started since `asked` is not missing: the first live bar tells of it.
   * A newest page also ends early when the clock is further behind than the window reached. A bar from the future proves
   * a slow clock, so the window moves on from that bar, until the bars get ahead no faster than time does.
   * The last bar of a session can be shorter than `step`, so after a break another one may have begun sooner.
   * When the next day, week or month begins cannot be told from `step`: they differ in length, and a trading day can
   * begin on the day before. So a newest page of these ends only where an answer has no newer bar, or right after the last date.
   */
  const withRest = async (bars: Bar[]): Promise<Bar[]> => {
    for (let requests = 0; checkBars(bars) === null; requests++) {
      const last = bars.at(-1)!.time;
      const lead = last - Date.now();
      let isNear = false;
      // A trading day may open on the day before in UTC, and one more bar while an answer is on its way.
      if (before === undefined && lead >= lag + Math.min(step, DAY)) {
        lag = lead;
        end = last + step + Math.min(2000 * step, LONGEST_CLOSE);
      } else {
        const until = Math.min(end, before ?? asked + 1); // one may have started right then
        isNear = last + step >= until && !hasNewSession(last, until);
      }
      if (isNear && (before !== undefined || !isCalendarInterval(interval) || asked < last + EARLIEST)) {
        return bars;
      }
      if (!isNear && requests >= MAX_RESTS) {
        throw new Error(`The answer is still cut at its end after ${MAX_RESTS} more requests`);
      }
      const [rest] = await ask({
        // From the last bar itself on: some datafeeds report an error for a window without bars. Nor is a month always
        // as long as `step`.
        from: Math.floor(last / 1000),
        to: Math.ceil(end / 1000),
        // The window begins with the last bar itself, and one of a new session can come sooner than after `step`.
        countBack: Math.max(2, Math.min(limit, Math.ceil((end - last) / step))),
        firstDataRequest: false,
      });
      if (!Array.isArray(rest)) {
        return rest;
      }
      // With the last bar itself: it may have closed since the answer that ended with it.
      const newer = rest.filter((bar) => isOlder(bar) && !(bar?.time < last)).map(foreignBar);
      if (checkBars(newer) !== null) {
        return newer;
      }
      // A server that sends only the newest bars of a window may have left some out right after `last`.
      bars = lag && newer.length && newer[0]!.time > last ? newer : mergeBars(bars, newer);
      if (bars.at(-1)!.time === last) {
        return bars;
      }
    }
    return bars; // a bad one, which the loader reports
  };

  // Every retry moves the start strictly back in time.
  for (let attempt = 0; attempt <= RETRIES; attempt++) {
    const from = Math.floor((to - range) / 1000);
    const period: ForeignPeriod = {
      // Servers reject negative timestamps. A period that ends before 1970 has to keep them.
      from: to > 0 ? Math.max(0, from) : from,
      to: Math.ceil(to / 1000),
      countBack: limit,
      firstDataRequest: before === undefined,
    };
    const [bars, meta] = await ask(period);
    // Not an array: the loader reports it.
    if (!Array.isArray(bars)) {
      return bars;
    }
    // Only a real number is cut: anything else must reach the loader's check.
    const older = bars.filter(isOlder);
    if (older.length) {
      return withRest(older.map(foreignBar));
    }

    // Nothing older than 0 can be asked for.
    if (period.from === 0) {
      break;
    }
    // nextTime wins over noData. Some datafeeds send it in seconds. One that would lie years ahead then is in milliseconds.
    const nextTime = meta?.nextTime;
    const short = range < LONGEST_CLOSE;
    // Datafeeds send noData for any empty window, also one that only covers a closed night.
    if (!nextTime && meta?.noData && !short) {
      break;
    }
    // One second past nextTime, because `to` is exclusive.
    const next = nextTime
      ? (nextTime * 1000 > Math.max(to, asked) + 366 * DAY ? nextTime : nextTime * 1000) + 1000
      : NaN;
    if (next < to) {
      end = to = next;
    } else {
      end = period.from * 1000;
      range *= short ? 4 : 2;
    }
  }
  return [];
}
