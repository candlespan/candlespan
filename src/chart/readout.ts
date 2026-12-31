import { setText } from '../controls/element.ts';
import { spokenText } from '../controls/spoken.ts';
import type { Bar, Readout } from '../types.ts';
import { directionOf, priceWords, type Quote } from './legend.ts';
import { same } from './state-store.ts';

type Listener = (readout: Readout | null) => void;

/** What the prices of the legend are of. The rows come once the layers were asked. */
export type BarReadout = Omit<Readout, 'rows' | 'notices'>;

/** Runs the formats of the page. */
export function barReadout(
  { interval, selected, format, time }: Omit<Quote, 'bar'>,
  { symbol, bar, last, live }: { symbol: string; bar: Bar; last: Bar; live: boolean },
): BarReadout {
  const [open, high, low, close] = [format(bar.open), format(bar.high), format(bar.low), format(bar.close)];
  return {
    symbol,
    interval,
    bar: { ...bar },
    time: time('full'),
    selected,
    direction: directionOf(bar),
    live,
    prices: { open, high, low, close },
    last: { price: last.close, text: format(last.close), time: last.time },
  };
}

/** Who reads what the chart shows. Nobody gets the same twice, and nobody an old one once a listener has changed the chart. */
export class Readouts {
  private current: Readout | null = null;
  private readonly listeners = new Map<Listener, Readout | null>(); // and what each was told last
  private readonly ofPage: () => Listener | undefined;
  /** undefined: it has not heard anything yet. */
  private toldPage: Readout | null | undefined;
  private destroyed = false;

  constructor(ofPage: () => Listener | undefined) {
    this.ofPage = ofPage;
  }

  /** Without a listener there is nothing to work out. */
  get wanted(): boolean {
    return this.listeners.size > 0 || this.ofPage() !== undefined;
  }

  show(next: Readout | null): void {
    if (this.destroyed) {
      return;
    }
    if (!same(next, this.current, 5)) {
      this.current = next;
    }
    const { current } = this;
    const page = this.ofPage();
    // Also null at the start: its strip can still have the price of another chart that was in this place.
    if (!page) {
      this.toldPage = undefined;
    } else if (this.toldPage !== current) {
      this.toldPage = current;
      this.tell(page, current);
    }
    for (const [listener, told] of [...this.listeners]) {
      if (this.current !== current || this.destroyed) {
        return;
      }
      if (told === current || !this.listeners.has(listener)) {
        continue;
      }
      this.listeners.set(listener, current);
      this.tell(listener, current);
    }
  }

  /** Another symbol. With nothing to take away the next frame says it: `createChart` may not have returned yet. */
  clear(): void {
    if (this.current) {
      this.show(null);
    }
  }

  /** The prices stay, but nothing says any more that they are the newest. */
  stop(): void {
    if (this.current?.live) {
      this.show({ ...this.current, live: false });
    }
  }

  /** Tells it the last one before this returns. */
  watch(listener: Listener): () => void {
    // The same function twice is two listeners.
    const own: Listener = (readout) => listener(readout);
    this.listeners.set(own, this.current);
    this.tell(own, this.current);
    return () => void this.listeners.delete(own);
  }

  destroy(): void {
    this.destroyed = true;
    this.listeners.clear();
  }

  private tell(listener: Listener, readout: Readout | null): void {
    try {
      listener(readout);
    } catch (error) {
      console.error('candlespan: a readout listener threw', error);
    }
  }
}

/** Says the bar that was picked with the keyboard. A price that ticks in it is not spoken. */
export class SpokenBar {
  private readonly element: HTMLElement;
  private time: number | null = null;

  constructor(root: HTMLElement) {
    this.element = spokenText(root, { 'aria-live': 'polite', 'data-part': 'spoken-bar' });
  }

  /** `quote` is null if none is picked. */
  show(quote: Quote | null): void {
    const { bar } = quote ?? {};
    if ((bar?.time ?? null) === this.time) {
      return;
    }
    this.time = bar?.time ?? null;
    setText(this.element, quote && bar ? [quote.time('full'), priceWords(bar, quote)].join(', ') : '');
  }
}
