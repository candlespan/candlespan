import type { Layer } from '../module-types.ts';
import { sessionsIn } from '../time/sessions.ts';
import { indexOf, type EventIndex } from './groups.ts';
import { placeIn } from './periods.ts';
import type { ChartEvent } from './types.ts';

export type ChartData = Pick<Parameters<NonNullable<Layer['update']>>[0], 'bars' | 'symbol' | 'interval' | 'complete'>;

const EMPTY: EventIndex = { all: [], slots: [] };

/** Which events stand at which bars. A new price of a bar changes nothing of it, and costs nothing. */
export class EventModel {
  private data: ChartData | null = null;
  private events: readonly ChartEvent[] = [];
  private available: readonly string[] = [];
  private hidden: readonly string[] = [];
  private kept: EventIndex | null = EMPTY;
  /** Another number with every change of the events, and not with new bars. */
  revision = 0;

  get chart(): ChartData | null {
    return this.data;
  }

  setBars(next: ChartData): void {
    const { data } = this;
    this.data = next;
    const { bars, symbol, interval, complete } = next;
    const isSame =
      data &&
      data.symbol === symbol &&
      data.interval === interval &&
      data.complete === complete &&
      data.bars.length === bars.length;
    // The list is a new one with every price.
    if (!isSame || data.bars.some(({ time }, i) => time !== bars[i]!.time)) {
      this.kept = null;
    }
  }

  /** Those of other symbols do not count. */
  setEvents(events: readonly ChartEvent[]): void {
    if (events === this.events) {
      return;
    }
    this.events = events;
    this.changed();
  }

  setKinds(available: readonly string[], hidden: readonly string[]): void {
    if (available === this.available && hidden === this.hidden) {
      return;
    }
    this.available = available;
    this.hidden = hidden;
    this.changed();
  }

  get index(): EventIndex {
    return (this.kept ??= this.build());
  }

  private changed(): void {
    this.kept = null;
    this.revision++;
  }

  private build(): EventIndex {
    const { data, available, hidden } = this;
    if (!data?.bars.length) {
      return EMPTY;
    }
    const { symbol } = data;
    const shown = available.filter((kind) => !hidden.includes(kind));
    const own = this.events.filter((event) => event.symbolId === symbol.id && shown.includes(event.kind));
    return own.length ? indexOf(own, available, symbol.timezone, placeIn(data, symbol, sessionsIn(symbol))) : EMPTY;
  }
}
