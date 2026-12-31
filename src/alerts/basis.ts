import type { Clock } from '../clock.ts';
import { inTime } from '../data/time-limit.ts';
import { intervalMs } from '../interval.ts';
import { because } from '../tell-page.ts';
import { pricesSince, type LastBar } from '../time/adjusted.ts';
import type { Bar, Interval } from '../types.ts';
import type { ChartData } from './seat.ts';
import { LIMIT, POLL } from './source.ts';
import type { Alert } from './types.ts';

export type PricesNow = ReturnType<typeof pricesSince>;

/** The newest ones that are older than `before`. */
export type PastBars = (
  interval: Interval,
  before: number,
  limit: number,
  signal: AbortSignal,
) => Promise<readonly Bar[]>;

const DAY = 86_400_000;

interface Asked {
  /** 'asking' until the datafeed has answered. A question that failed is asked again. */
  answer: PricesNow | 'asking';
  /** Before the chart had bars, as in a page that was opened in the background. */
  readonly isEarly: boolean;
  /** Of the symbol on the chart: what is asked for ends with it. */
  readonly signal: AbortSignal;
  cancel(): void;
}

export interface BasisParts {
  readonly clock: Clock;
  /** There is an answer. */
  changed(): void;
  report(error: unknown): void;
}

/** Whether the last bar of `then` still has its price among the bars of `now`. */
const lastIn = (then: ChartData, { bars, interval, complete, symbol: { timezone } }: ChartData) => {
  const last = then.bars.at(-1);
  return last && pricesSince({ ...last, interval: then.interval }, bars, { interval, timezone, complete });
};

/** A split can come while the page sleeps or shows another symbol. Then the bars that the chart had have other prices now. */
function goesOn(before: ChartData, now: ChartData): boolean {
  if (!before.bars.length || now.bars[0] === before.bars[0]) {
    return true;
  }
  const found = lastIn(before, now);
  // The newest minutes do not reach back to the start of the day that was there before. But that day has the last one of them.
  return found === 'same' || (found === 'unknown' && lastIn(now, before) === 'same');
}

/** Whether the prices of a symbol are still those of the time when an alert was set. A split makes others of all of them. */
export class Basis {
  private data: ChartData | null = null;
  private readonly found = new Map<string, PricesNow>();
  /** Older than what the chart has loaded, so the datafeed was asked. */
  private readonly asked = new Map<string, Asked>();
  private readonly parts: BasisParts;
  private isTold = false;

  constructor(parts: BasisParts) {
    this.parts = parts;
  }

  /** `since(alert)` is 'unknown' only when the datafeed has answered without the bars of then. */
  since(
    { symbolId, bar }: Pick<Alert, 'symbolId' | 'bar'>,
    data: ChartData,
    past: PastBars,
    signal: AbortSignal,
  ): PricesNow | 'asking' {
    if (!bar) {
      return 'unknown';
    }
    const { data: before } = this;
    // A new price changes nothing in the bars of before.
    if (data.bars[0] !== before?.bars[0] || data.interval !== before?.interval || data.complete !== before.complete) {
      this.found.clear();
    }
    if (data.symbol.id !== before?.symbol.id || !goesOn(before, data)) {
      this.end();
    }
    this.data = data;
    const key = `${symbolId} ${bar.time} ${bar.interval} ${bar.open}`;
    let found = this.found.get(key);
    if (!found) {
      const { bars, interval, complete, symbol } = data;
      found = pricesSince(bar, bars, { interval, timezone: symbol.timezone, complete });
      this.found.set(key, found);
    }
    if (found !== 'unknown') {
      return found;
    }
    let asked = this.asked.get(key);
    const isEarly = !data.bars.length;
    // The trader has looked at another symbol before the answer came. Or a split can have come before the first bars. Then the alert goes
    // on with the answer that it has until there is another one.
    if (!asked || (asked.answer === 'asking' && asked.signal.aborted) || (asked.isEarly && !isEarly)) {
      asked?.cancel();
      asked = { answer: asked?.answer ?? 'asking', isEarly, signal, cancel() {} };
      this.asked.set(key, asked);
      void this.ask(asked, bar, data, past);
    }
    return asked.answer;
  }

  end(): void {
    for (const each of this.asked.values()) {
      each.cancel();
    }
    this.asked.clear();
  }

  private async ask(asked: Asked, bar: LastBar, data: ChartData, past: PastBars): Promise<void> {
    const { clock, changed, report } = this.parts;
    const { signal } = asked;
    const { symbol } = data;
    const isOver = () => signal.aborted || ![...this.asked.values()].includes(asked);
    // Days reach back further than minutes.
    const interval = symbol.intervals.includes('1D') ? '1D' : bar.interval;
    try {
      await null; // this can be in the middle of a picture, and the datafeed is code of the page
      const end = bar.time + (interval === '1D' ? 2 * DAY : intervalMs(interval));
      const bars = await inTime(LIMIT, (own) => past(interval, end, 5, own), signal, clock);
      if (isOver()) {
        return;
      }
      asked.answer = pricesSince(bar, bars, { interval, timezone: symbol.timezone, complete: false });
      changed();
    } catch (cause) {
      if (isOver()) {
        return;
      }
      if (!this.isTold) {
        report(because('The prices of before cannot be compared, and are asked for again', cause));
      }
      this.isTold = true;
      asked.cancel = clock.after(POLL, () => void this.ask(asked, bar, data, past));
    }
  }
}
