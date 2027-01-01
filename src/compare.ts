import { showSymbols } from './compare/attach.ts';
import { compareField } from './compare/field.ts';
import { ComparedList } from './compare/list.ts';
import { rowMenu } from './compare/row-menu.ts';
import {
  withOptions,
  type CompareApi,
  type ComparedItem,
  type ComparedSymbol,
  type CompareLiveOptions,
  type CompareOptions,
} from './compare/options.ts';
import { readSymbols, startingSymbols, type KeyedSymbol, type SymbolStore } from './compare/stored-list.ts';
import { systemClock } from './clock.ts';
import { canPaint } from './controls/contrast.ts';
import { readMatches } from './controls/search/matches.ts';
import type { ChartModule } from './module-types.ts';
import { tellInOrder } from './tell-page.ts';
import { createUndo } from './undo.ts';
import { showUndoRow } from './legend-rows/undo-row.ts';

export type {
  CompareApi,
  ComparedItem,
  ComparedSymbol,
  CompareLiveOptions,
  CompareMatch,
  CompareOptions,
} from './compare/options.ts';
export type { ChartModule } from './module-types.ts';

/**
 * Other symbols on the chart, as lines in percent or with their real prices in a pane of their own. With `search` traders
 * can add some themselves. Throws for a wrong option.
 */
export function compare<const Feed extends string = never>(
  options?: CompareOptions<Feed>,
): ChartModule<'compare', CompareApi<Feed>, { symbols: readonly ComparedSymbol[] }>;
export function compare(
  options: CompareOptions = {},
): ChartModule<'compare', CompareApi, { symbols: readonly ComparedSymbol[] }> {
  const first = withOptions({}, options as CompareLiveOptions);
  const start = startingSymbols(options.initial);
  return {
    name: 'compare',
    title: 'Compared symbols',
    settings: { symbols: { default: start.symbols, read: readSymbols } },
    attach(chart) {
      const { settings, reportError, text } = chart;
      let current = first;
      const store: SymbolStore = {
        get now() {
          return settings.now.symbols as readonly KeyedSymbol[];
        },
        get from() {
          return settings.from.symbols;
        },
        get opened() {
          return settings.opened;
        },
        set: (symbols, home) => settings.set({ symbols }, home),
      };
      const list = new ComparedList(current, store, { datafeed: chart.datafeed, report: reportError, canPaint });
      const undo = createUndo(
        {
          get entries() {
            return list.items;
          },
          remove(key) {
            const item = list.items.find((item) => item.key === key);
            if (item) {
              list.remove(item);
            }
          },
          put: (symbols, home) => list.put(symbols, home),
          watch: (listener) => list.watch(listener),
        },
        store,
      );
      const canChange = () => !settings.fixed.includes('symbols');
      const hasMenu = () => current.controls && canChange();
      let removed = ''; // its name, which only a loaded one has
      const remove = (item: ComparedItem) => {
        removed = symbols.nameOf(item);
        undo.remove(item.key);
      };
      const symbols = showSymbols(chart, list, {
        settings: () => current,
        hasMenu,
        remove,
        set: (item, opener) => menu.toggle(item, opener),
        hide: (item, hidden) => list.change(item, { hidden }),
      });
      const find = (key: string) => list.items.find((item) => item.key === key);
      const twinOf = (item: ComparedItem) =>
        list.items.find((other) => other !== item && other.symbol === item.symbol && other.datafeed === item.datafeed);
      const menu = rowMenu(chart, {
        find,
        nameOf: symbols.nameOf,
        hasTwin: (item) => twinOf(item) !== undefined,
        change: (item, changes) => list.change(item, changes),
      });
      const field = compareField(chart, {
        read: (answer) => readMatches(answer, (symbol, datafeed) => list.flawOf(symbol, datafeed)),
        add({ symbol, name, datafeed }) {
          const { length } = list.items;
          list.add(symbol, datafeed === undefined ? {} : { datafeed });
          return list.items.length > length
            ? text('{symbol} added', { symbol: name })
            : text('{symbol} is there already', { symbol: name });
        },
        remove(key) {
          const item = find(key);
          if (item) {
            remove(item);
          }
        },
      });
      const showField = () => {
        const { search, max } = current;
        if (!search || !canChange()) {
          return field.show(null);
        }
        const isFull = list.items.filter(({ canLoad: available }) => available).length >= max;
        const full = max === 1 ? text('At most 1 symbol') : text('At most {max} symbols', { max });
        const entries = () =>
          list.items.map((item) => {
            const name = { symbol: symbols.nameOf(item) };
            const label =
              item.pane === 'own' && twinOf(item)
                ? text('Remove {symbol} from its own pane', name)
                : text('Remove {symbol}', name);
            return { key: item.key, label, color: item.color ?? 'transparent' };
          });
        field.show({ search, entries, full: isFull ? full : null, hasButton: current.controls });
      };
      const follow = () => {
        symbols.follow();
        showField();
        menu.show();
      };
      const tell = tellInOrder(
        (saved: ComparedSymbol[]) => current.onChange?.(saved),
        reportError,
        'the compared symbols',
      );
      let isReady = false;
      list.watch((isNews) => {
        follow();
        if (isNews && isReady) {
          tell(list.saved());
        }
      });
      const undoRow = showUndoRow(
        chart,
        list,
        {
          last: () => undo.last,
          labelOf: () => text('{symbol} removed', { symbol: removed }),
          isOn: hasMenu,
          undo() {
            undo.undo();
            field.say(text('{symbol} added', { symbol: removed }));
          },
        },
        systemClock,
      );
      list.show();
      isReady = true;
      settings.watch(() => {
        list.show();
        showField();
        if (!hasMenu()) {
          menu.close();
        }
        undoRow.show();
      });
      chart.watch(() => {
        // The chart may have another datafeed, or another language.
        list.show();
        showField();
      });
      for (const flaw of start.flaws) {
        reportError(flaw);
      }

      const api: CompareApi = {
        get isOpen() {
          return field.isOpen;
        },
        open: (at) => field.open(at),
        close: () => field.close(),
        get active() {
          list.show();
          return list.items;
        },
        add: ({ symbol, ...options }) => list.add(symbol, options),
        change: (item, changes) => list.change(item, changes),
        remove: (item) => list.remove(item),
        update(changes) {
          current = withOptions(current, changes);
          list.configure(current);
          follow();
          if (!hasMenu()) {
            menu.close();
          }
          undoRow.show();
        },
      };
      const cleanup = () => {
        field.show(null);
        menu.close();
        undoRow.end();
      };
      return { api, cleanup };
    },
  };
}
