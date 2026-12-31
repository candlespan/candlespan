import { reasonOf } from '../reason-of.ts';
import { ChartError, type Bar, type Datafeed, type Interval, type SymbolInfo } from '../types.ts';
import { checkBars, checkUnit, copyBar } from './bars.ts';
import { inTime } from './time-limit.ts';

const FULL_PAGE = 1000;

/** So often a page that lacks the newest bar is asked for again, after 1, 2 and 4 seconds. Some histories never have the open one. */
export const MAX_BEHIND = 3;

/** Whether a live bar has opened just now: a history may get the one before it some seconds late, and the clock may be fast. */
export const justOpened = ({ time }: Bar): boolean => Date.now() - time < 20_000;

/** A newest page that does not reach the bars that are already known. Unlike a broken one, a longer page may do it. */
export class StalePage extends ChartError {
  constructor() {
    super('invalid-data', 'stale or empty page: it ends before bars that were already received');
  }
}

/** An older page with only newer bars: the datafeed ignores `before`, so this is not the end of the history. */
export class NewerPage extends ChartError {
  constructor() {
    super('invalid-data', 'getBars returned only bars newer than `before`, not older ones or an empty array');
  }
}

export interface HistorySource {
  /** A checked page of frozen copies, all older than `before`. Without `before`, the newest page. */
  page(signal: AbortSignal, before?: number, limit?: number): Promise<Bar[]>;
}

export function historySource(datafeed: Datafeed, symbol: SymbolInfo, interval: Interval): HistorySource {
  return {
    async page(signal, before, limit = FULL_PAGE) {
      let page: readonly Bar[];
      try {
        const request = before === undefined ? { symbol, interval, limit } : { symbol, interval, limit, before };
        page = await inTime(datafeed, (own) => datafeed.getBars(request, own), signal);
      } catch (cause) {
        // From intervals built from smaller ones, which check the bars they are built from.
        throw cause instanceof StalePage || cause instanceof NewerPage ? cause : datafeedError(cause);
      }
      const reason = checkBars(page) ?? checkUnit(page, interval);
      if (reason) {
        throw new ChartError('invalid-data', reason);
      }
      const copies = page.map((bar) => Object.freeze(copyBar(bar)));
      if (before === undefined) {
        return copies;
      }
      const older = copies.filter((bar) => bar.time < before);
      if (!older.length && copies.some((bar) => bar.time > before)) {
        throw new NewerPage();
      }
      return older;
    },
  };
}

export function datafeedError(cause: unknown): ChartError {
  return new ChartError('datafeed', reasonOf(cause), { cause });
}
