import { intervalMs } from '../interval.ts';
import type { Layer, LegendRow, ModuleChart } from '../module-types.ts';
import { isObject } from '../tell-page.ts';
import { pricesSince, type LastBar } from '../time/adjusted.ts';
import type { ChartTypeDefinition, TypeLayer, TypeSettings } from './define.ts';

/** The price of a type with `level`. It belongs to a symbol, and to the prices of that time. */
export interface TypeLevel {
  /** As in `chart.state.symbol`. */
  readonly symbol: string;
  readonly price: number;
  /** The last bar of the chart when the price was given. By it the chart finds out that a split has changed the prices since. */
  readonly lastBar?: LastBar | undefined;
}

/** Throws for what is none. Saved ones come from outside. */
export function readLevel(value: unknown): TypeLevel {
  if (!isObject(value)) {
    throw new TypeError('"level" must be an object');
  }
  const { symbol, price, lastBar } = value as Partial<TypeLevel>;
  if (typeof symbol !== 'string') {
    throw new TypeError('"level" needs the symbol that it is for');
  }
  if (!Number.isFinite(price)) {
    throw new RangeError('"level" needs a price');
  }
  if (lastBar !== undefined) {
    if (!isObject(lastBar) || !Number.isFinite(lastBar.time) || !Number.isFinite(lastBar.open)) {
      throw new TypeError('"lastBar" of "level" needs a time and an open');
    }
    intervalMs(lastBar.interval);
  }
  return { symbol, price: price!, lastBar };
}

type Data = Parameters<NonNullable<Layer['update']>>[0];

/** Remembers that prices have changed. On an interval where the bar of then is not loaded the old price would come back. */
export interface ChangedPrices {
  of?: TypeLevel | undefined;
}

export interface LevelAround {
  /** Read in every frame. */
  level(): TypeLevel | undefined;
  readonly changed: ChangedPrices;
  /** It was given in this chart before there were bars, so there is nothing to check. */
  isNew(level: TypeLevel): boolean;
  readonly text: ModuleChart['text'];
  symbol(): string;
  format(price: number): string;
  /** Undefined: no button in the row. */
  readonly open: ((button: HTMLElement) => void) | undefined;
}

function check(
  level: TypeLevel | undefined,
  { changed, isNew, symbol }: LevelAround,
  { bars, symbol: info, interval, complete }: Data,
) {
  if (level?.symbol !== symbol()) {
    return { price: null, says: 'none' } as const;
  }
  const { price, lastBar } = level;
  const found = lastBar ? pricesSince(lastBar, bars, { interval, timezone: info.timezone, complete }) : 'unknown';
  if (found !== 'unknown') {
    changed.of = found === 'changed' ? level : undefined;
  }
  if (changed.of === level) {
    return { price: null, says: 'changed' } as const;
  }
  return { price, says: found === 'unknown' && !isNew(level) ? 'unchecked' : 'nothing' } as const;
}

/** The layer of a type with `level`, which is asked for a new one when the price that counts is another one, and the row that says the price. */
export function levelLayer(type: ChartTypeDefinition, settings: TypeSettings, around: LevelAround): TypeLayer {
  const { text, format, open } = around;
  const make = (level: number | null) => type.layer!(Object.freeze({ ...settings, level }));
  let layer = make(null);
  let now: ReturnType<typeof check> = { price: null, says: 'none' };
  let data: Data | undefined;
  let checked: TypeLevel | undefined;

  const take = (next: Data) => {
    const before = now.price;
    checked = around.level();
    now = check(checked, around, next);
    data = next;
    if (now.price === before) {
      return layer.update?.(next);
    }
    layer = make(now.price);
    // It has seen none of the bars yet.
    return layer.update?.({ ...next, changedFrom: 0 });
  };
  /** With another price the layer stays, and so does the button in its row that has the focus. */
  const follow = () => data && around.level() !== checked && void take(data);

  return {
    get history() {
      return layer.history;
    },
    // By that bar it knows whether the prices have changed since.
    needsBefore: (time) => (checked?.lastBar?.time ?? Infinity) < time || (layer.needsBefore?.(time) ?? false),
    update: take,
    range(from, to) {
      follow();
      return layer.range?.(from, to) ?? null;
    },
    draw(painter, frame) {
      follow();
      return layer.draw(painter, frame);
    },
    legend(index) {
      follow();
      const own = layer.legend?.(index) ?? null;
      if (!data?.bars.length) {
        return own;
      }
      const name = text(type.name);
      const row = (label: string, more: Partial<LegendRow>): LegendRow => ({
        key: 'level',
        label,
        note: own?.note,
        ...more,
        values: [...(more.values ?? []), ...(own?.values ?? [])],
        actions: [
          ...(open ? [{ icon: 'settings' as const, label: text('Price of {type}', { type: name }), run: open }] : []),
          ...(own?.actions ?? []),
        ],
      });
      const { price, says } = now;
      if (says === 'none') {
        return row(text('{type}: no price for {symbol}', { type: name, symbol: data.symbol.name }), { always: true });
      }
      if (says === 'changed') {
        return row(text('{type}: prices have changed', { type: name }), { always: true });
      }
      const note =
        says === 'unchecked' ? { text: text('Not checked for changed prices'), kind: 'quiet' as const } : own?.note;
      return row(name, { values: [{ text: format(price), color: 'currentColor' }], note });
    },
  };
}
