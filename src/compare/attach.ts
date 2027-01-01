import { chartColors } from '../controls/contrast.ts';
import type { Layer, LegendRow, ModuleChart, OtherSymbol, Pane } from '../module-types.ts';
import { otherSymbols } from '../other-symbols.ts';
import type { Theme } from '../types.ts';
import { onlyRow, symbolLine } from './line.ts';
import type { ComparedList } from './list.ts';
import type { ComparedItem, Settings } from './options.ts';

/** Of a line against the background, as WCAG wants it for what is no text. */
const LEAST_CONTRAST = 3;

interface Shown {
  item: ComparedItem;
  readonly symbol: OtherSymbol | undefined; // undefined: this page cannot load it
  putOn(): void;
  takeOff(): void;
  /** Loads it again if another datafeed has the name of its own. */
  renew(): void;
}

export interface Look {
  settings(): Settings;
  /** Whether the rows have buttons. */
  hasMenu(): boolean;
  remove(item: ComparedItem): void;
  /** Color and pane. `opener` is the button. */
  set(item: ComparedItem, opener: HTMLElement): void;
  hide(item: ComparedItem, isHidden: boolean): void;
}

export interface ShownSymbols {
  /** Brings the chart to what the list has, after every change of it and after new settings. */
  follow(): void;
  /** What a trader calls it. With its datafeed where another one has the same name. */
  nameOf(item: ComparedItem): string;
}

/** The same symbol of the same datafeed, wherever it stands. */
const isSame = (one: ComparedItem, other: ComparedItem) =>
  one.key === other.key &&
  one.symbol === other.symbol &&
  one.datafeed === other.datafeed &&
  one.canLoad === other.canLoad;

export function showSymbols(
  chart: ModuleChart,
  list: ComparedList,
  { settings, hasMenu, remove, set, hide }: Look,
): ShownSymbols {
  const { text } = chart;
  let shown: readonly Shown[] = [];
  let theme!: Theme;
  let colors = new Map<string, string>(); // as they can be seen on the background, by those that were given
  chart.watch((state) => {
    if (state.theme === theme) {
      return;
    }
    ({ theme } = state);
    colors = new Map();
  });
  const seen = (given: string) => {
    const color = colors.get(given) ?? chartColors(theme).clear(given, LEAST_CONTRAST);
    colors.set(given, color);
    return color;
  };

  const plainName = (item: ComparedItem) =>
    shown.find((own) => isSame(own.item, item))?.symbol?.info?.name ?? item.symbol;
  const nameOf = (item: ComparedItem) => {
    const name = plainName(item);
    const isTwice = list.items.some((other) => other.datafeed !== item.datafeed && plainName(other) === name);
    return isTwice ? `${name} (${item.datafeed})` : name;
  };
  const feedOf = ({ datafeed }: ComparedItem) => (datafeed === undefined ? undefined : settings().datafeeds[datafeed]);

  const actionsOf = ({ item, symbol }: Shown): LegendRow['actions'] => {
    if (!hasMenu()) {
      return undefined;
    }
    const name = { symbol: nameOf(item) };
    const again = { icon: 'again', label: text('Try again: {symbol}', name), run: () => symbol?.reload() } as const;
    const off = { icon: 'remove', label: text('Remove {symbol}', name), run: () => remove(item) } as const;
    // While it loads they are the same as later, or a button would go from under a finger.
    const own = {
      icon: 'settings',
      label: text('Settings of {symbol}', name),
      run: (opener: HTMLElement) => set(item, opener),
    } as const;
    const sight = item.hidden
      ? ({ icon: 'show', label: text('Show {symbol}', name), run: () => hide(item, false) } as const)
      : ({ icon: 'hide', label: text('Hide {symbol}', name), run: () => hide(item, true) } as const);
    return [...(!symbol ? [] : symbol.status === 'failed' ? [again, sight] : [own, sight]), off];
  };

  const make = (item: ComparedItem): Shown => {
    let feed = feedOf(item);
    // Without a name it follows the datafeed of the chart.
    const symbol = item.canLoad ? chart.loadSymbol(otherSymbols, item.symbol, feed) : undefined;
    const layer: Layer = symbol
      ? symbolLine(symbol, () => ({
          color: seen(own.item.color!),
          row: settings().legend ? { actions: actionsOf(own) } : null,
        }))
      : // It is said in any case, or a trader would take it for removed.
        onlyRow(() => ({
          always: true,
          label: item.symbol,
          values: [],
          actions: actionsOf(own),
          note: { text: text('Not available here'), kind: 'error' },
        }));
    const hiddenLayer = onlyRow(() =>
      settings().legend
        ? {
            key: item.symbol,
            label: nameOf(own.item),
            values: [],
            note: { text: text('hidden'), kind: 'quiet' },
            actions: actionsOf(own),
          }
        : null,
    );
    let pane: Pane | undefined;
    let end = () => {};
    const own: Shown = {
      item,
      symbol,
      putOn() {
        pane = symbol && own.item.pane === 'own' ? chart.addPane({ format: symbol.format }) : chart.main;
        end = pane.addLayer(symbol && own.item.hidden ? hiddenLayer : layer);
      },
      takeOff() {
        end();
        // Does nothing on the main pane.
        pane?.remove();
      },
      renew() {
        const next = feedOf(item);
        if (!symbol || !next || next === feed) {
          return;
        }
        feed = next;
        symbol.reload(next);
      },
    };
    return own;
  };

  const showNow = () => {
    const { items } = list;
    const left = shown.filter((own) => items.some((item) => isSame(own.item, item)));
    const gone = shown.filter((own) => !left.includes(own));
    for (const own of gone) {
      own.takeOff();
    }
    const next = items.map((item) => left.find((own) => isSame(own.item, item)) ?? make(item));
    // Since when the percentages count can depend on the order, so what stands behind a change is put on again.
    const first = next.findIndex(
      (own, i) => own !== left[i] || own.item.pane !== items[i]!.pane || own.item.hidden !== items[i]!.hidden,
    );
    const behind = first < 0 ? next.length : first;
    for (const own of left.slice(behind)) {
      own.takeOff();
    }
    shown = next;
    next.forEach((own, i) => void (own.item = items[i]!));
    for (const own of next.slice(behind)) {
      own.putOn();
    }
    chart.redraw();
    // Last: it runs code of the datafeeds.
    for (const { symbol } of gone) {
      symbol?.remove();
    }
    for (const own of next) {
      own.renew();
    }
  };

  let isShowing = false;
  let isStale = false;
  return {
    nameOf,
    /** A datafeed that hears of an end may change the list again: that is shown after this one, or the older list would win. */
    follow() {
      isStale = true;
      if (isShowing) {
        return;
      }
      isShowing = true;
      try {
        while (isStale) {
          isStale = false;
          showNow();
        }
      } finally {
        isShowing = false;
      }
    },
  };
}
