import { isInterval } from '../../interval.ts';
import type { Layer } from '../../module-types.ts';
import { pricesSince, type LastBar } from '../../time/adjusted.ts';
import { isObject } from '../../tell-page.ts';
import { isTime } from '../stored-list.ts';
import type { StoredDrawing } from '../types.ts';

export type PricesNow = ReturnType<typeof pricesSince>;
type Data = Parameters<NonNullable<Layer['update']>>[0];

export const WARNING = '#d9730d';

const isBar = (bar: unknown): bar is LastBar =>
  isObject(bar) &&
  isTime((bar as LastBar).time) &&
  Number.isFinite((bar as LastBar).open) &&
  isInterval((bar as LastBar).interval);

/** Whether the prices are still those of the time when something was drawn. */
export class ChangedPrices {
  private data: Data | null = null;
  /** By the bar of then. 'changed' stays where that bar is not loaded, as on another interval. */
  private readonly known = new Map<string, PricesNow>();
  private readonly checked = new Set<string>();

  /** True: what was found before can be another thing now. */
  update(data: Data): boolean {
    const { data: before } = this;
    this.data = data;
    if (data.symbol.id !== before?.symbol.id) {
      this.known.clear();
    }
    // A new price changes nothing in the bars of before.
    else if (
      data.bars[0] === before.bars[0] &&
      data.interval === before.interval &&
      data.complete === before.complete
    ) {
      return false;
    }
    this.checked.clear();
    return true;
  }

  /** What a new drawing of this symbol remembers. */
  lastBar(symbolId: string | null): LastBar | undefined {
    const bar = this.data?.symbol.id === symbolId ? this.data?.bars.at(-1) : undefined;
    return bar && { time: bar.time, interval: this.data!.interval, open: bar.open };
  }

  since({ symbolId, lastBar }: Pick<StoredDrawing, 'symbolId' | 'lastBar'>): PricesNow {
    // The bars can still be those of the symbol before.
    if (this.data?.symbol.id !== symbolId || !isBar(lastBar)) {
      return 'unknown';
    }
    const key = `${lastBar.time} ${lastBar.interval} ${lastBar.open}`;
    if (!this.checked.has(key)) {
      this.checked.add(key);
      const {
        bars,
        interval,
        complete,
        symbol: { timezone },
      } = this.data;
      const found = pricesSince(lastBar, bars, { interval, timezone, complete });
      if (found !== 'unknown' || this.known.get(key) !== 'changed') {
        this.known.set(key, found);
      }
    }
    return this.known.get(key)!;
  }
}
