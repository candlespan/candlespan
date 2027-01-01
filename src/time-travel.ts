import { isCalendarInterval } from './interval.ts';
import type { Layer, ModuleChart, PlaceRules } from './module-types.ts';
import { formatTime } from './scale/time-labels.ts';
import { fromZoned, toZoned } from './scale/time-zone.ts';
import { isDay, startOf } from './time/periods.ts';
import type { ChartState } from './types.ts';

/** Pages of older bars that one call may cost. */
const PAGES = 50;
/** A shorter wait is not worth a text that comes and goes. In milliseconds. */
const PATIENCE = 400;
/** So long a text stays that is about nothing the trader could change. */
const READ = 8000;
const DAY = 86_400_000;

/** 'YYYY-MM-DD', as the exchange counts it, or Unix milliseconds. */
export type DayOrTime = string | number;

export const dayOf = (time: number) => new Date(time).toISOString().slice(0, 10);

/** Throws for what is neither. */
export function checkTime(who: string, day: DayOrTime): void {
  if (typeof day === 'number' ? Number.isFinite(day) : isDay(day)) {
    return;
  }
  throw new TypeError(`${who} needs a day like "2026-03-12" or a time in milliseconds, got "${String(day)}"`);
}

/** The day of a time, as a time in UTC. The time of a daily bar is that already. */
const zonedDay = (time: number, timezone: string, isDated: boolean) =>
  isDated && time % DAY === 0 ? time : toZoned(time, timezone);

/** As the bars of the chart have it: one of a day, a week or a month begins at midnight in UTC. `isEnd`: a day counts to its end. */
export function barTimeOf(
  day: DayOrTime,
  { interval, info }: Pick<ChartState, 'interval' | 'info'>,
  isEnd = false,
): number {
  const isDated = isCalendarInterval(interval);
  const { timezone } = info!;
  if (typeof day === 'number') {
    return isDated ? Date.parse(dayOf(zonedDay(day, timezone, true))) : day;
  }
  return isDated
    ? Date.parse(day)
    : isEnd
      ? fromZoned(Date.parse(day) + DAY, timezone) - 1
      : fromZoned(Date.parse(day), timezone);
}

/** In the language of the chart. */
export const dateOf = (
  day: DayOrTime,
  { interval, info, language }: Pick<ChartState, 'interval' | 'info' | 'language'>,
): string =>
  formatTime(
    typeof day === 'number' ? zonedDay(day, info!.timezone, isCalendarInterval(interval)) : Date.parse(day),
    '1D',
    'UTC',
    language.locale,
  );

type Data = Parameters<NonNullable<Layer['update']>>[0];

export interface TimeTravel {
  /** The oldest bar that is loaded. */
  readonly oldest: { readonly time: number; readonly isComplete: boolean } | undefined;
  /** Ends the call that is on, and takes its text away. */
  stop(): void;
  /**
   * Brings `from`, and what `rest` says by then, into the plot. It waits for the symbol, loads what is older, and says on the chart
   * what takes long or cannot be reached. Then it shows the first bar there is. False: not all of it, or somebody has moved the chart.
   * False at once while there can be no picture, because loading has failed. If it works later, the chart still goes there.
   */
  go(
    from: DayOrTime,
    rest?: (state: ChartState) => Omit<Exclude<Parameters<ModuleChart['show']>[1], 'latest'>, 'from' | 'pages'>,
  ): Promise<boolean>;
  end(): void;
}

/** The one way back in time, for a date that a trader looks for and for a range that a page wants. */
export function timeTravel({ main, text, notice, watch, show }: ModuleChart, places: PlaceRules): TimeTravel {
  let state!: ChartState;
  let series: (Pick<Data, 'complete'> & { readonly first: number }) | undefined;
  let pages = 0; // that have come since the newest call
  let current: object | undefined; // the newest call
  let ready = () => {}; // whoever waits for the symbol and its bars
  let giveUp = () => {}; // answers the newest call
  let of: string | undefined;
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const after = (ms: number, run: () => void) => {
    const timer = setTimeout(() => {
      timers.delete(timer);
      run();
    }, ms);
    timers.add(timer);
  };
  /** Before that, and while loading has failed, a frame without bars would end the search. */
  const canShow = () => !!state.info && state.status !== 'failed';
  const stop = () => {
    current = undefined;
    giveUp();
    notice(null);
  };

  main.addLayer({
    update({ bars, complete }) {
      const first = bars[0]!.time;
      if (series && first < series.first) {
        pages++;
      }
      series = { first, complete };
    },
    draw() {},
  });
  watch((next) => {
    state = next;
    const now = `${next.symbol} ${next.interval}`;
    if (of !== undefined && of !== now) {
      // What is still said is about the bars of before.
      stop();
      series = undefined;
    }
    of = now;
    if (canShow()) {
      ready();
    }
    if (next.status === 'failed') {
      giveUp();
    }
  });

  const travel: TimeTravel['go'] = async (from, rest = () => ({})) => {
    const call = (current = {});
    const isOld = () => call !== current;
    pages = 0;
    while (!canShow() && !isOld()) {
      const before = ready;
      await new Promise<void>((resolve) => {
        ready = () => {
          before();
          resolve();
        };
      });
    }
    if (isOld()) {
      return false;
    }
    const { interval } = state;
    const time = barTimeOf(from, state);
    const date = dateOf(from, state);
    let isWaiting = true;
    after(PATIENCE, () => isWaiting && !isOld() && notice(text('Loading back to {date}', { date })));
    const more = rest(state);
    const isShown = await show(places, { ...more, from: time, pages: PAGES });
    isWaiting = false;
    if (isOld()) {
      return false;
    }
    const tooEarly = !isShown && !!series && series.first > time;
    const showFirst = () => {
      const { first } = series!;
      return show(places, { ...more, from: first, to: more.to === undefined ? undefined : Math.max(first, more.to) });
    };
    // A day begins before its first bar.
    if (tooEarly && series!.complete && startOf(series!.first, interval) <= barTimeOf(from, state, true)) {
      notice(null);
      return showFirst();
    }
    const hasNone = tooEarly && series!.complete;
    const isFar = tooEarly && pages >= PAGES;
    notice(
      hasNone
        ? text('No prices before {date}', { date: dateOf(series!.first, state) })
        : isFar
          ? text('{date} is too far back for {interval}', { date, interval: text(interval) })
          : null,
    );
    after(READ, () => isOld() || notice(null));
    if (hasNone) {
      await showFirst();
    }
    return isShown;
  };

  return {
    get oldest() {
      return series && { time: series.first, isComplete: series.complete };
    },
    stop,
    go: (from, rest) =>
      new Promise((resolve, reject) => {
        stop();
        giveUp = () => resolve(false);
        travel(from, rest).then(resolve, reject);
        if (state.status === 'failed') {
          giveUp();
        }
      }),
    end() {
      current = undefined;
      for (const timer of timers) {
        clearTimeout(timer);
      }
      ready();
      giveUp();
    },
  };
}
