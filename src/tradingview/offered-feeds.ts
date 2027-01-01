import { isCalendarInterval } from '../interval.ts';
import type { Interval } from '../types.ts';
import type { BarFeed } from '../building/bar-feed.ts';
import { buildFeed } from '../building/built-feed.ts';
import { sessionStarts } from '../building/session-starts.ts';
import type { ForeignSymbol } from './foreign-types.ts';
import { intervalSources } from './intervals.ts';
import { toInterval } from './resolution.ts';
import { parseSession } from './session.ts';

/** Every interval a symbol can be shown in, in the order the datafeed lists them, with the feed that delivers it. */
export function offeredFeeds(
  id: string,
  symbol: ForeignSymbol,
  resolutions: readonly string[],
  served: BarFeed,
  builds: boolean,
  warn: (message: string) => void,
): Map<Interval, BarFeed> {
  const calendar = parseSession(symbol.session ?? '', symbol.corrections, symbol.timezone);
  const feeds = new Map<Interval, BarFeed>();
  const left: Interval[] = [];
  const starts = calendar ? sessionStarts(calendar) : [];
  const sources = intervalSources(symbol, resolutions, starts);
  for (const [interval, source] of sources) {
    if (!source) {
      feeds.set(interval, served);
      continue;
    }
    if (!builds) {
      left.push(interval);
      continue;
    }
    if (!calendar && !interval.endsWith('M')) {
      warn(
        `candlespan: cannot read the session or corrections of "${id}": no intervals below a day are built, and weeks start on Monday`,
      );
    }
    if (calendar || isCalendarInterval(interval)) {
      feeds.set(interval, buildFeed(served, source, calendar, warn));
    }
  }
  if (left.length) {
    warn(
      `candlespan: "${id}" lists ${left.join(', ')} and does not serve them. They are not offered, unless "builtIntervals: true" builds them from smaller bars`,
    );
  }
  const lost = new Set(resolutions.map(toInterval).filter((interval) => interval && !sources.has(interval)));
  if (lost.size) {
    warn(
      `candlespan: "${id}" lists ${[...lost].join(', ')} and does not serve them. They are not offered, and cannot be built from the bars it serves`,
    );
  }
  return feeds;
}
