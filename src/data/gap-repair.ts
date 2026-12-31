import { ChartError, type Bar } from '../types.ts';
import { NewerPage, StalePage, type HistorySource } from './history-source.ts';

// A failed page starts the repair over, so a longer one might never end.
const MAX_PAGES = 20;
// Closes most gaps, and the chart is live again sooner: a full page can take half a second longer.
const SMALL_PAGE = 100;

export interface Gap {
  connected: boolean; // the bars reach `from`, so they can be merged with what is loaded
  bars: Bar[];
}

export interface Repair {
  readonly controller: AbortController;
  readonly known: number | undefined; // time of the last bar from before the gap
  readonly atOnce: boolean; // a page that lacks the bar at `reach` is taken all the same
  outdated: boolean; // live bars were lost after its request
  reach: number | undefined; // time of a live bar that proves a page without it too old
  behind: number; // pages that were asked for again because they lack the newest bar
  small: boolean; // a small page may do
  failed: number; // requests without a page that can be used, also those from before a restart
}

/** Where bars may be missing, because no page had them yet. */
export interface Hole {
  after: number; // time of the last bar before it
  to: number; // a page that ends here or later knows whether there are any
}

export const NO_HOLE: Hole = { after: Infinity, to: -Infinity };

/** The first one between bars that come after `from`, up to the live bar at `reach`. A quiet market looks the same. Months differ in length. */
export function holeAfter(from: number, reach: number, bars: readonly Bar[], interval: number): Hole | null {
  const isBehind = ({ time }: Bar, i: number) =>
    time > from && time <= reach && time - (bars[i - 1]?.time ?? time) > 1.5 * interval;
  const next = bars.findIndex(isBehind);
  return next < 0 ? null : { after: bars[next - 1]!.time, to: reach };
}

/** `short`: the page lacks also the last loaded bar. */
export function tooEarly(short: boolean, hole: Hole | null): ChartError {
  const reasons = [
    short && 'the last loaded bar keeps its last seen state until a later page has it',
    hole && `bars may be missing after ${new Date(hole.after).toISOString()} until a later page has them`,
  ];
  return new ChartError(
    'invalid-data',
    `The newest history page still ends too early, so ${reasons.filter(Boolean).join(', and ')}`,
  );
}

/**
 * Fetches pages from the newest one backwards until they overlap `from`, or gives up connecting them.
 * `known` is the last loaded bar. Without it, one page. `small` asks for a small page first.
 * The full page only has to reach `least`: the caller decides how long it waits for a bar after that one.
 */
export async function fetchGap(
  history: HistorySource,
  known: number | undefined,
  signal: AbortSignal,
  from = known,
  small = true,
  least?: number,
): Promise<Gap> {
  if (known === undefined || from === undefined) {
    return { connected: false, bars: await history.page(signal) };
  }
  let bars = await newestPage(history, known, signal, small, least ?? known);
  for (let pages = 1; pages < MAX_PAGES && bars[0]!.time > from; pages++) {
    const page = await history.page(signal, bars[0]!.time).catch((error: unknown) => {
      if (error instanceof NewerPage) {
        return []; // the newest bars are right without older ones, and live
      }
      throw error;
    });
    signal.throwIfAborted();
    if (!page.length) {
      break;
    }
    bars = [...page, ...bars];
  }
  return { connected: bars[0]!.time <= from, bars };
}

/** Reaches the loaded bars. */
async function newestPage(
  history: HistorySource,
  known: number,
  signal: AbortSignal,
  small: boolean,
  least: number,
): Promise<Bar[]> {
  const reaches = (page: Bar[], time: number) => page.length > 0 && page.at(-1)!.time >= time;
  if (small) {
    const page = await history.page(signal, undefined, SMALL_PAGE).catch((error: unknown) => {
      // Built bars find out themselves that a page is stale. After any other error the next request has to wait.
      if (error instanceof StalePage) {
        return [];
      }
      throw error;
    });
    signal.throwIfAborted();
    if (reaches(page, known)) {
      return page;
    }
    // Where nothing has traded for long, a datafeed may find bars only for a full page.
  }
  const full = await history.page(signal);
  signal.throwIfAborted();
  // An older or empty one is stale, not the end of history.
  if (!reaches(full, least)) {
    throw new StalePage();
  }
  return full;
}
