import type { Clock } from '../clock.ts';
import { sameJson } from '../json.ts';
import type { PageLife } from '../page-life.ts';
import { because } from '../tell-page.ts';
import { checkHours, readHours } from '../time/hours.ts';
import { sessionsOf } from '../time/sessions.ts';
import type { ChartState, SymbolInfo } from '../types.ts';
import { askAbout, type Asking } from './asking.ts';
import type { ReadInfo } from './read-info.ts';
import { DAY, marketTimes, type MarketTimes } from './days.ts';
import { stateAt } from './state.ts';
import type { MarketHours, MarketNow, MarketSource } from './types.ts';

/** Milliseconds between two looks at the clock: a laptop that was shut or a clock that was corrected is noticed by then. */
const LOOK = 60_000;

/** The year 10000, which leaves room for what is worked out from it. */
const LATEST = Date.UTC(10000, 0);

export interface Market {
  readonly now: MarketNow;
  /** The clock of the source, or that of the device. */
  time(): number;
  /** Null: nobody has told the hours. */
  readonly times: MarketTimes | null;
  readonly isSlow: boolean;
  show(
    state: ChartState,
    options: { readonly source: MarketSource; readonly again: number; readonly isAnyLink: boolean },
  ): void;
  refresh(): void;
  end(): void;
}

const NOTHING: MarketNow = Object.freeze({
  symbolId: null,
  answer: 'waiting',
  answered: null,
  info: null,
  state: null,
  days: Object.freeze([]),
  timezone: null,
} as const);

/**
 * What is known about the market of a chart, in one object that the line, the panel and the page read. `looked`: after a minute
 * or a change, and `isNew` says whether `now` is another one.
 */
export function createMarket(
  { clock, life, report }: { clock: Clock; life: Pick<PageLife, 'watch' | 'hidden'>; report(error: unknown): void },
  looked: (isNew: boolean) => void,
): Market {
  let source: MarketSource | null = null;
  let symbol: SymbolInfo | null = null;
  let name = ''; // that of the page for it
  let timezone: string | null = null;
  let asking: Asking | null = null;
  let times: MarketTimes | null = null;
  let timesOf: unknown = null; // the hours that they were made of
  let infoOf: ReadInfo | null = null; // what `now.info` was made of
  let now = NOTHING;
  let cancel = () => {};
  let hasBadClock = false; // and somebody has been told
  let asked = ''; // the other options that it was asked with
  const reported = new Set<string>();
  const complain = (error: Error) => {
    if (reported.has(error.message)) {
      return;
    }
    reported.add(error.message);
    report(error);
  };

  const time = (): number => {
    if (source?.time) {
      let cause: unknown;
      try {
        const own = source.time();
        if (typeof own === 'number' && Math.abs(own) < LATEST) {
          return own;
        }
        cause = new Error('it is no time in milliseconds');
      } catch (thrown) {
        cause = thrown;
      }
      if (!hasBadClock) {
        report(because('"time" of the source cannot be used, so the clock of the device counts', cause));
      }
      hasBadClock = true;
    }
    return clock.now();
  };

  /** Those of the datafeed, or null without any that can be read. */
  const readFeed = ({ id, hours }: SymbolInfo) => {
    const flaw = checkHours(hours);
    if (flaw) {
      complain(new Error(`the trading hours of "${id}" in the datafeed: ${flaw}`));
    }
    return hours && !flaw ? hours : null;
  };
  const makeTimes = ({ timezone, ...info }: SymbolInfo, own: MarketHours | null | undefined): MarketTimes | null => {
    const feed = readFeed({ timezone, ...info });
    const hours = own === undefined ? feed : own;
    return hours && marketTimes(hours, timezone, own !== undefined, feed && sessionsOf(readHours(feed), timezone));
  };

  const lookAt = (): MarketNow => {
    if (!symbol || !asking) {
      return NOTHING;
    }
    const { answer, answered, info, isFresh, isStatusFresh } = asking;
    const { hours } = info ?? {};
    if (!timesOf || !sameJson(timesOf, [hours])) {
      timesOf = [hours];
      times = makeTimes(symbol, hours);
    }
    const at = time();
    const isSure = hours !== undefined;
    const state = stateAt(at, { times, status: info?.status, isFresh, isStatusFresh, isSure });
    // While it waits only what is no good news is news: a halt that was told, or a datafeed that is closed.
    const isKnown = answer !== 'waiting' || info?.status || state.is === 'closed' || state.is === 'break';
    const first = times?.dayOf(at) ?? 0;
    const days = times ? Array.from({ length: 7 }, (_, i) => times!.on(first + i * DAY)) : [];
    for (const { day, certain, sessions } of days) {
      if (certain || !isSure || !sessions.some(({ phase }) => phase === 'main')) {
        continue;
      }
      const other = makeTimes(symbol, undefined)?.on(day).sessions;
      if (other && !other.length) {
        const date = new Date(day).toISOString().slice(0, 10);
        complain(
          new Error(
            `the source has "${symbol.id}" open on ${date}, and the datafeed has it closed: a holiday is missing in one of them`,
          ),
        );
      }
    }
    return {
      symbolId: symbol.id,
      answer,
      answered,
      state: isKnown ? state : null,
      timezone,
      info: shown(info),
      days: days.map(({ isUsual: _, ...day }) => day),
    };
  };

  /** The same object for the same answer. Hours that cannot be read are none for the page. */
  const shown = (info: ReadInfo | null): MarketNow['info'] => {
    if (!info) {
      return null;
    }
    if (info === infoOf) {
      return now.info;
    }
    infoOf = info;
    return Object.freeze({ ...info, hours: info.hours ?? undefined });
  };

  const look = () => {
    cancel();
    const { info, ...next } = lookAt();
    // Not by content for the info: a `Date` has none.
    const isNew = info !== now.info || !sameJson(next, { ...now, info: undefined });
    if (isNew) {
      now = Object.freeze({ info, ...next });
    }
    if (symbol) {
      const at = time();
      const { status } = now.info ?? {};
      const changes = [now.state?.next?.time, status?.state === 'open' ? status.until : undefined].map(
        (each) => (each ?? Infinity) - at,
      );
      const soonest = Math.min(LOOK, ...changes.filter((wait) => wait > 0));
      cancel = clock.after(Math.max(1, soonest), look);
    }
    looked(isNew);
  };

  const leave = () => {
    asking?.end();
    asking = symbol = times = timesOf = infoOf = null;
    reported.clear();
  };

  return {
    get now() {
      return now;
    },
    time,
    get times() {
      return times;
    },
    get isSlow() {
      return asking?.isSlow ?? false;
    },
    show(state, { source: nextSource, again, isAnyLink }) {
      const { info } = state;
      const how = `${again} ${isAnyLink}`;
      const isOther =
        nextSource !== source || how !== asked || (symbol && (info ? info.id !== symbol.id : state.symbol !== name));
      if (isOther) {
        leave();
        if (nextSource !== source) {
          hasBadClock = false;
        }
        source = nextSource;
        asked = how;
      }
      timezone = state.timezone ?? (symbol ? timezone : null);
      if (info && !symbol) {
        symbol = info;
        name = state.symbol;
        // `watch` can tell something at once, before there is anything to look at.
        const changed = () => void (asking && look());
        asking = askAbout({ source: nextSource, symbolId: info.id, again, isAnyLink, clock, life, report, changed });
      } else if (info && info !== symbol) {
        // Loaded again, and the datafeed can have other hours for it now.
        symbol = info;
        timesOf = null;
      }
      look();
    },
    refresh: () => asking?.restart(),
    end() {
      leave();
      cancel();
    },
  };
}
