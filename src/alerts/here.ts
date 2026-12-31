import type { Clock } from '../clock.ts';
import type { ModuleChart } from '../module-types.ts';
import type { PageLife } from '../page-life.ts';
import { because } from '../tell-page.ts';
import type { Bar, ChartState, Datafeed, Interval } from '../types.ts';
import { Basis, type PastBars } from './basis.ts';
import { crosses, onLevel } from './crossing.ts';
import { wasMissed } from './missed.ts';
import type { ChartData } from './seat.ts';
import { POLL, type SourceList } from './source.ts';
import { streamOf, type Stream } from './stream.ts';
import type { Alert, AlertBar, AlertList, AlertsHere, Fired } from './types.ts';

export interface HereParts {
  readonly source: AlertsHere;
  readonly list: Pick<SourceList, 'alerts' | 'begin' | 'take' | 'read'>;
  readonly chart: Pick<ModuleChart, 'datafeed' | 'reportError' | 'scope'>;
  readonly clock: Clock;
  wall(): number;
  readonly page: Pick<PageLife, 'hidden' | 'watch'>;
  changed(): void;
  /** This tab was the first one that saw it, and it is stored. */
  fired(item: Alert): void;
}

interface Watched {
  readonly datafeed: Datafeed;
  readonly symbol: string;
  readonly id: string;
  readonly interval: Interval;
  readonly stream: Stream;
}

/**
 * Why an alert waits for something else than its price. 'check': its prices are others by now, 'unsure': nobody has those of
 * then, 'failing': the datafeed gives none, 'unsaved': it was reached, and that cannot be stored, 'missed': it was reached while
 * nobody watched, and waits for the next time.
 */
export type Reason = 'check' | 'unsure' | 'failing' | 'unsaved' | 'missed' | 'waiting' | 'elsewhere' | null;
/** Those that a trader has to know without looking for them. */
const STOPPED: readonly Reason[] = ['check', 'unsure', 'failing'];
/** Failures in a row until a trader hears of an alert whose record cannot be stored. */
const PATIENCE = 3;
/** Milliseconds until the first try after a failed one. Each time twice as long. */
const AGAIN = 1000;

/** What it waits for. One that was moved while its record could not be stored waits anew. */
const waitOf = ({ id, rule, bar }: Alert) => `${rule.when} ${rule.price} ${bar?.time} ${id}`;

/** Watches the prices for alerts that no server has. */
export class Here {
  private readonly parts: HereParts;
  private readonly basis: Basis;
  private watched: Watched | null = null;
  private standing: readonly Alert[] = [];
  private standingIds: ReadonlySet<string> = new Set();
  private data: ChartData | null = null;
  /** Of the symbol on the chart, for those that do not stand. */
  private reasons = new Map<string, Reason>();
  private symbolId: string | undefined;
  /** Looked up with another bar, and not with each price: `count` is how many there were. Of the bars before only when one has changed. */
  private missed: {
    readonly bars: readonly Bar[];
    readonly of: WeakMap<Alert, { readonly count: number; readonly was: boolean }>;
  } | null = null;
  /** By `waitOf`: alerts whose record is being written, with what ends the wait for the next try. */
  private readonly firing = new Map<string, () => void>();
  private readonly unsaved = new Map<string, Alert & { readonly fired: Fired }>();
  private isEnded = false;

  constructor(parts: HereParts) {
    this.parts = parts;
    this.basis = new Basis({
      clock: parts.clock,
      changed: () => this.isEnded || parts.changed(),
      report: (error) => parts.chart.reportError(error),
    });
  }

  /** Those of this symbol that wait for their price come in, and out come those with prices that are still the same ones. */
  stand(waiting: readonly Alert[], state: ChartState, data: ChartData | null): readonly Alert[] {
    this.data = data;
    this.symbolId = state.info?.id;
    this.reasons = new Map();
    this.standing = data ? waiting.filter((each) => this.isRight(each, state, data)) : [];
    this.standingIds = new Set(this.standing.map(({ id }) => id));
    this.follow(state, data);
    return this.standing;
  }

  /** The bar of then tells whether the prices have changed since, and the bars after it whether the price was missed. */
  needsBefore(time: number): boolean {
    const first = this.data?.bars[0]?.time ?? Infinity;
    return this.standing.some(
      (each) => this.isMissed(each) || (!!each.bar && each.bar.time >= first && each.bar.time < time),
    );
  }

  /** What a new price remembers. */
  get bar(): AlertBar | undefined {
    const bar = this.data?.bars.at(-1);
    return bar && { time: bar.time, interval: this.data!.interval, open: bar.open };
  }

  reasonOf(alert: Alert): Reason {
    if (alert.fired || alert.paused) {
      return null;
    }
    if (this.unsaved.has(waitOf(alert))) {
      return 'unsaved';
    }
    if (alert.symbolId !== this.symbolId) {
      return 'elsewhere';
    }
    const { stream } = this.watched ?? {};
    if (this.standingIds.has(alert.id)) {
      if (stream?.isFailing) {
        return 'failing';
      }
      return this.isMissed(alert) ? 'missed' : stream?.isWaiting ? 'waiting' : null;
    }
    return this.reasons.get(alert.id) ?? 'waiting';
  }

  /** One that has reached its price, which cannot be stored. */
  get notStored(): (Alert & { readonly fired: Fired }) | undefined {
    return [...this.unsaved.values()][0];
  }

  /** The one of the symbol on the chart that a trader has to look at first: not watched, and that does not end by itself, or missed. */
  worstOf(all: readonly Alert[]): 'stopped' | 'missed' | null {
    const reasons = all.map((each) => this.reasonOf(each));
    return reasons.some((each) => STOPPED.includes(each)) ? 'stopped' : reasons.includes('missed') ? 'missed' : null;
  }

  private isMissed(alert: Alert): boolean {
    const { data } = this;
    if (!data || !alert.bar || this.firing.has(waitOf(alert))) {
      return false;
    }
    const { bars } = data;
    const { missed: before } = this;
    if (before?.bars !== bars) {
      // The last one was still being watched, so nobody has looked at it.
      const goesOn =
        before !== null &&
        before.bars.length <= bars.length &&
        before.bars.every((bar, i) => bar === bars[i] || i === before.bars.length - 1);
      this.missed = { bars, of: goesOn ? before.of : new WeakMap() };
    }
    const { of } = this.missed!;
    let known = of.get(alert);
    if (known?.count !== bars.length) {
      of.set(
        alert,
        (known = { count: bars.length, was: known?.was || wasMissed(alert.rule, alert.bar, data, known?.count) }),
      );
    }
    return known!.was;
  }

  end(): void {
    this.isEnded = true;
    this.watched?.stream.end();
    this.watched = null;
    this.standing = [];
    this.basis.end();
    for (const cancel of this.firing.values()) {
      cancel();
    }
  }

  private isRight(alert: Alert, { symbol }: ChartState, data: ChartData): boolean {
    const { chart } = this.parts;
    const { signal } = chart.scope();
    const datafeed = chart.datafeed();
    const past: PastBars = async (interval, before, limit, signal) =>
      datafeed.getBars({ symbol: await datafeed.resolveSymbol(symbol, signal), interval, before, limit }, signal);
    const prices = this.basis.since(alert, data, past, signal);
    if (prices === 'same') {
      return true;
    }
    this.reasons.set(alert.id, prices === 'changed' ? 'check' : prices === 'unknown' ? 'unsure' : 'waiting');
    return false;
  }

  private follow({ symbol, live }: ChartState, data: ChartData | null): void {
    const { watched, parts, standing } = this;
    const datafeed = parts.chart.datafeed();
    const isSame =
      watched &&
      data &&
      watched.datafeed === datafeed &&
      watched.symbol === symbol &&
      watched.id === data.symbol.id &&
      watched.interval === data.interval;
    if (isSame && standing.length) {
      return;
    }
    this.watched = null;
    watched?.stream.end();
    if (!data || !standing.length || this.isEnded) {
      return;
    }
    const { clock, page, chart, changed } = parts;
    const { interval } = data;
    const { id, tickSize } = data.symbol;
    const bar = data.bars.at(-1);
    // What is drawn is the price of now, unless nothing is drawn.
    const first = bar && live && !page.hidden ? { time: bar.time, close: bar.close } : null;
    const stream = streamOf({
      datafeed,
      symbol,
      id,
      tickSize,
      interval,
      clock,
      page,
      first,
      changed,
      wall: () => parts.wall(),
      report: (error) => chart.reportError(error),
      // Also while the list cannot be read: a record is only stored for an alert that is still the same.
      crossed: (before, now) =>
        this.standing.filter((each) => {
          const { when, price } = each.rule;
          const seen = (value: number) => onLevel(value, price, tickSize);
          return !this.firing.has(waitOf(each)) && crosses(when, price, seen(before), seen(now));
        }),
      fire: (alerts, fired) => alerts.forEach((each) => void this.fire(each, fired)),
    });
    this.watched = { datafeed, symbol, id, interval, stream };
  }

  /** Tries until it is stored or somebody was faster: the price that was seen does not come again. */
  private async fire(item: Alert, fired: Fired, failures = 0): Promise<void> {
    const { source, list, chart, clock, changed } = this.parts;
    const wait = waitOf(item);
    if (!failures && this.firing.has(wait)) {
      return;
    }
    this.firing.set(wait, () => {});
    let answer: AlertList | null;
    try {
      answer = await source.fire(item, fired);
    } catch (cause) {
      if (this.isEnded) {
        return;
      }
      if (!failures) {
        chart.reportError(because('An alert has fired and could not be stored', cause));
      }
      this.firing.set(
        wait,
        clock.after(Math.min(POLL, AGAIN * 2 ** failures), () => void this.fire(item, fired, failures + 1)),
      );
      if (failures + 1 < PATIENCE) {
        return;
      }
      this.unsaved.set(wait, { ...item, fired });
      return changed();
    }
    this.firing.delete(wait);
    this.unsaved.delete(wait);
    if (this.isEnded) {
      return;
    }
    // Another tab was faster, or somebody has changed it.
    if (!answer) {
      list.read();
    } else {
      list.take(answer, list.begin());
    }
    changed();
    // Who hears of the change can have signed out.
    if (!answer || this.isEnded) {
      return;
    }
    const now = list.alerts.find(({ id }) => id === item.id);
    this.parts.fired(now?.fired ? now : { ...item, fired });
  }
}
