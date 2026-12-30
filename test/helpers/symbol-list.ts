import { ComparedList } from '../../src/compare/list.ts';
import { withOptions, type CompareLiveOptions, type ComparedSymbol } from '../../src/compare/options.ts';
import { readSymbols, type KeyedSymbol } from '../../src/compare/stored-list.ts';
import { plain } from '../../src/json.ts';
import type { Datafeed } from '../../src/types.ts';
import { FakeDatafeed } from './fake-datafeed.ts';

/** A list of compared symbols, with a store as the chart has one. `initial` is what was saved. */
export function symbolList(options: CompareLiveOptions = {}, initial: readonly unknown[] = []) {
  const reports: string[] = [];
  const heard: boolean[] = []; // `isNews` of every change
  const chart = { feed: new FakeDatafeed() as Datafeed };
  const kept = (symbols: readonly unknown[]) => readSymbols(plain(symbols));
  const store = {
    now: kept(initial),
    from: 'layout' as const,
    opened: 0,
    set: (symbols: readonly KeyedSymbol[] = []) => void (store.now = kept(symbols)),
  };
  let settings = withOptions({}, options);
  const list = new ComparedList(settings, store, {
    datafeed: () => chart.feed,
    canPaint: (color) => /^#\w{6}$/.test(color),
    report: ({ message }) => void reports.push(message),
  });
  list.show();
  list.watch((isNews) => heard.push(isNews));
  return {
    list,
    store,
    chart,
    reports,
    heard,
    update: (changes: CompareLiveOptions) => list.configure((settings = withOptions(settings, changes))),
    /** The list as another tab or an opened layout brings it. */
    bring(symbols: readonly ComparedSymbol[]) {
      store.now = kept(symbols);
      list.show();
    },
    names: () => list.items.map(({ symbol }) => symbol),
    colors: () => list.items.map(({ color }) => color),
    loaded: () => list.items.filter(({ canLoad: available }) => available).map(({ symbol }) => symbol),
  };
}
