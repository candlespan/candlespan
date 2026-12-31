import { checkBars, jumpCheck } from '../data/bars.ts';
import { MAX_BEHIND } from '../data/history-source.ts';
import { intervalMs, isCalendarInterval } from '../interval.ts';
import type { Bar, Interval, SymbolInfo } from '../types.ts';
import type { BarFeed } from './bar-feed.ts';
import { buildBars } from './build-bars.ts';
import type { SessionCalendar } from './calendar.ts';
import { CORRECTABLE, LiveBuilder, newestPeriods } from './live-builder.ts';
import { periodStart } from './periods.ts';
import { wholePeriods } from './whole-periods.ts';

interface Chart {
  newest: readonly (readonly Bar[])[]; // small bars of the newest periods in the last latest page
  live: Set<LiveBuilder>;
}

/** Serves larger intervals, built from the `source` bars of a feed. */
export function buildFeed(
  feed: BarFeed,
  source: Interval,
  calendar: SessionCalendar | null,
  warn: (message: string) => void,
): BarFeed {
  // By the symbol object, which links the history of a chart to its subscription. A chart keeps its object when only the
  // interval changes, and a host that caches symbols shares one between charts.
  const charts = new WeakMap<SymbolInfo, Map<Interval, Chart>>();

  const chartOf = (symbol: SymbolInfo, target: Interval) => {
    const byInterval = charts.get(symbol) ?? new Map<Interval, Chart>();
    const chart = byInterval.get(target) ?? { newest: [], live: new Set() };
    charts.set(symbol, byInterval.set(target, chart));
    return chart;
  };

  const ofDays = isCalendarInterval(source);
  const startsOf = (symbol: SymbolInfo, target: Interval) => {
    return (time: number) => {
      const start = periodStart(time, target, calendar);
      if (start === null) {
        warn(`candlespan: "${symbol.id}" has bars outside its session, they are left out of built intervals`);
      }
      if (ofDays && time % 86_400_000 !== 0) {
        warn(
          `candlespan: daily bars of "${symbol.id}" do not open at 00:00 UTC of their trading day, so days may be in the wrong week or month`,
        );
      }
      return start;
    };
  };

  return {
    source,

    async getBars(request, signal) {
      const { symbol, interval: target } = request;
      const startOf = startsOf(symbol, target);
      const opens = calendar && target.endsWith('D') ? calendar.opens : undefined;
      const latest = request.before === undefined;
      const chart = chartOf(symbol, target);
      for (let behind = 0; ; behind++) {
        const reloads = latest ? [...chart.live].map((live) => ({ live, reload: live.startReload() })) : [];
        try {
          const unsure = Math.min(...reloads.map(({ live }) => live.unsure));
          let bars: readonly Bar[] = await wholePeriods(feed, source, request, startOf, signal, opens, unsure);
          if (checkBars(bars) !== null) {
            return bars as Bar[];
          }
          if (behind === MAX_BEHIND || !reloads.some(({ live, reload }) => live.isBehind(reload, bars))) {
            const short = reloads.some(({ live, reload }) => live.isShort(reload, bars));
            const end = bars.at(-1)?.time ?? -Infinity;
            for (const { live, reload } of reloads) {
              bars = live.finishReload(reload, bars, end);
            }
            // Only what the history has counts: the bars that one chart has put on the page prove nothing to the others.
            for (const { live, reload } of reloads) {
              if (end < reload.known) {
                live.doubt();
              }
            }
            if (short) {
              const kept = `so the open ${target} bar has its last seen state until a later load`;
              warn(
                `candlespan: the history of "${symbol.id}" ends before the last ${source} bar that was received, ${kept}`,
              );
            }
            if (latest) {
              chart.newest = newestPeriods(bars, startOf, CORRECTABLE + 1);
            }
            return buildBars(bars, target, calendar);
          }
        } finally {
          for (const { live, reload } of reloads) {
            live.cancelReload(reload);
          }
        }
        await pause(1000 * 2 ** behind, signal);
      }
    },

    subscribeBars({ symbol, interval: target }, handlers) {
      const chart = charts.get(symbol)?.get(target);
      if (!chart) {
        // Without its history the subscription would never have a whole bar, and the chart would stand still.
        throw new Error(
          `getBars and subscribeBars need the same SymbolInfo object to build ${target} bars of "${symbol.id}": pass on the object you got, not a copy`,
        );
      }
      const build = (small: readonly Bar[]) => buildBars(small, target, calendar)[0]!;
      const late = (closed: boolean) =>
        warn(
          closed
            ? `candlespan: "${symbol.id}" sent a small bar of a closed ${target} bar, it is left out until the next load`
            : `candlespan: "${symbol.id}" sent only ${source} bars older than the newest one, so the price of the ${target} bar stands still`,
        );
      const live = new LiveBuilder(
        chart.newest,
        startsOf(symbol, target),
        build,
        handlers,
        late,
        jumpCheck(intervalMs(source)),
      );
      const close = () => {
        live.close();
        chart.live.delete(live);
      };
      chart.live.add(live);
      try {
        const unsubscribe = feed.subscribeBars({ symbol, interval: source }, live);
        return () => {
          close();
          unsubscribe();
        };
      } catch (error) {
        close();
        throw error;
      }
    },
  };
}

function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, ms);
    signal.addEventListener('abort', abort, { once: true });
  });
}
