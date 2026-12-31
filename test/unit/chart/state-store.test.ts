import { expect, test, vi } from 'vitest';
import { StateStore } from '../../../src/chart/state-store.ts';
import type { ChartState, Interval, SymbolInfo, Theme } from '../../../src/types.ts';

const initial: ChartState = {
  symbol: 'AAPL',
  info: null,
  interval: '1D',
  status: 'loading',
  message: null,
  live: false,
  theme: { background: '#000000' } as Theme,
  language: { locale: undefined },
  chartType: 'candles',
  scale: 'linear',
  priceLabels: 'price',
  timezone: null,
  barWidth: 8,
};

test('watchers hear every change once, with the whole state', () => {
  const store = new StateStore(initial);
  const heard: ChartState[][] = [[], []];
  store.watch((state) => heard[0]!.push(state));
  const unwatch = store.watch((state) => heard[1]!.push(state));
  const ready: ChartState = { ...initial, status: 'ready', live: true };
  store.set(ready);
  unwatch();
  store.set(initial);
  expect(heard).toEqual([[ready, initial], [ready]]);
  expect(store.current).toEqual(initial);
});

test('an equal state is not reported', () => {
  const store = new StateStore(initial);
  const listener = vi.fn();
  store.watch(listener);
  store.set({ ...initial, theme: { ...initial.theme }, language: { locale: undefined } });
  expect(listener).not.toHaveBeenCalled();
  store.set({ ...initial, language: { locale: 'pl' } });
  expect(listener).toHaveBeenCalledTimes(1);
  // More in it than before is a change too.
  store.set({ ...initial, language: { locale: 'pl', texts: {} } });
  expect(listener).toHaveBeenCalledTimes(2);
});

test('the symbol info is reported when it comes and when it goes', () => {
  const store = new StateStore(initial);
  const heard: unknown[] = [];
  store.watch(({ info }) => heard.push(info));
  const info = { id: 'AAPL', name: 'Apple', tickSize: 0.01, timezone: 'UTC', intervals: [] };
  for (const next of [info, { ...info }, null]) {
    store.set({ ...initial, info: next });
  }
  expect(heard).toEqual([info, null]);
});

test('what is equal stays the same object, so that the page can compare it by identity', () => {
  const info = () => ({
    id: 'AAPL',
    name: 'Apple',
    tickSize: 0.01,
    timezone: 'UTC',
    intervals: ['1D', '1h'] as Interval[],
  });
  const language = (retry: string) => ({ locale: 'pl', texts: { Retry: retry } });
  const first: ChartState = { ...initial, info: info(), language: language('Ponów') };
  const store = new StateStore(first);
  const heard: ChartState[] = [];
  store.watch((state) => heard.push(state));
  // As after a reload.
  store.set({ ...first, info: info(), language: language('Ponów') });
  expect(heard).toEqual([]);
  expect(store.current).toBe(first);
  store.set({ ...first, info: info(), live: true, language: language('Jeszcze raz') });
  expect(heard).toMatchObject([{ live: true, language: { texts: { Retry: 'Jeszcze raz' } } }]);
  expect(heard[0]!.info).toBe(first.info);
  expect(heard[0]!.theme).toBe(first.theme);
  expect(Object.isFrozen(heard[0])).toBe(true);
  // Another list of intervals is a change.
  for (const intervals of [['1D'], ['1h', '1D'], ['1h', '1D', '1W']] as Interval[][]) {
    store.set({ ...store.current, info: { ...info(), intervals } });
    expect(heard.at(-1)!.info!.intervals).toEqual(intervals);
  }
  expect(heard).toHaveLength(4);
});

test('an info with equal hours stays the object it was', () => {
  const info = (mon: string[]) =>
    ({
      id: 'AAPL',
      name: 'Apple',
      tickSize: 0.01,
      timezone: 'UTC',
      intervals: ['1h'],
      hours: { week: { mon } },
    }) as SymbolInfo;
  const first = info(['09:30-16:00']);
  const store = new StateStore({ ...initial, info: first });
  store.set({ ...initial, info: info(['09:30-16:00']) });
  expect(store.current.info).toBe(first);
  const longer = info(['09:30-16:00', '17:00-18:00']);
  store.set({ ...initial, info: longer });
  expect(store.current.info).toBe(longer);
});

test('what lies deeper than the lists of a state is compared by identity, so an object that refers to itself ends', () => {
  const texts = () => {
    const loop: Record<string, unknown> = {};
    loop.self = loop;
    return { Retry: loop as unknown as string };
  };
  const store = new StateStore({ ...initial, language: { texts: texts() } });
  const listener = vi.fn();
  store.watch(listener);
  store.set({ ...initial, language: { texts: { ...store.current.language.texts } } });
  expect(listener).not.toHaveBeenCalled();
  store.set({ ...initial, language: { texts: texts() } });
  expect(listener).toHaveBeenCalledTimes(1);
});

test('a watcher that causes a change: nobody hears the older state after the newer one', () => {
  const store = new StateStore(initial);
  const heard: string[] = [];
  store.watch((state) => {
    heard.push(`first ${state.symbol}`);
    if (state.symbol === 'MSFT') {
      store.set({ ...state, symbol: 'TSLA' });
    }
  });
  store.watch((state) => heard.push(`second ${state.symbol}`));
  store.set({ ...initial, symbol: 'MSFT' });
  expect(heard).toEqual(['first MSFT', 'first TSLA', 'second TSLA']);
});

test('a watcher that stores the state after causing a change ends on the newest one', () => {
  const store = new StateStore(initial);
  let ticket = '';
  store.watch((state) => {
    if (state.symbol === 'BAD') {
      store.set({ ...state, symbol: 'SLOW' });
    }
    ticket = state.symbol;
  });
  store.set({ ...initial, symbol: 'BAD' });
  expect(ticket).toBe('SLOW');
  // And the store reports again afterwards.
  store.set({ ...initial, symbol: 'MSFT' });
  expect(ticket).toBe('MSFT');
});

test('a watcher removed during a report is not called', () => {
  const store = new StateStore(initial);
  const listener = vi.fn();
  store.watch(() => unwatch());
  const unwatch = store.watch(listener);
  store.set({ ...initial, symbol: 'MSFT' });
  expect(listener).not.toHaveBeenCalled();
});

test('a watcher that throws does not stop the others', () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const store = new StateStore(initial);
  const cause = new Error('boom');
  const listener = vi.fn();
  store.watch(() => {
    throw cause;
  });
  store.watch(listener);
  store.set({ ...initial, symbol: 'MSFT' });
  expect(listener).toHaveBeenCalledTimes(1);
  expect(log).toHaveBeenCalledWith(expect.any(String), cause);
  log.mockRestore();
});

test('watch with `now`: that watcher hears the current state at once, the others do not', () => {
  const store = new StateStore(initial);
  const [other, listener] = [vi.fn(), vi.fn()];
  store.watch(other);
  store.watch(listener, true);
  expect(listener.mock.calls).toEqual([[initial]]);
  expect(other).not.toHaveBeenCalled();
});

test('a watcher that changes the state in its first call hears of it after that call, like everyone else', () => {
  const store = new StateStore(initial);
  const heard: string[] = [];
  store.watch(({ symbol }) => heard.push(`other ${symbol}`));
  store.watch((state) => {
    if (state.symbol === 'AAPL') {
      store.set({ ...state, symbol: 'MSFT' });
    }
    heard.push(`own ${state.symbol}`);
  }, true);
  expect(heard).toEqual(['own AAPL', 'other MSFT', 'own MSFT']);
});

test('a watcher that is added during a report with `now` is called before watch returns', () => {
  const store = new StateStore(initial);
  const heard: string[] = [];
  store.watch(({ symbol }) => {
    if (symbol !== 'MSFT') {
      return;
    }
    store.watch((state) => heard.push(state.symbol), true);
    heard.push('added');
  });
  store.set({ ...initial, symbol: 'MSFT' });
  expect(heard).toEqual(['MSFT', 'added']);
});

test('one that is added during a report and changes the state: nobody hears the older state after the newer one', () => {
  const store = new StateStore(initial);
  const heard: string[] = [];
  store.watch(({ symbol }) => {
    if (symbol === 'MSFT') {
      store.watch((state) => {
        if (state.symbol === 'MSFT') {
          store.set({ ...state, symbol: 'TSLA' });
        }
        heard.push(`new ${state.symbol}`);
      }, true);
    }
    heard.push(`old ${symbol}`);
  });
  store.set({ ...initial, symbol: 'MSFT' });
  expect(heard).toEqual(['new MSFT', 'old MSFT', 'old TSLA', 'new TSLA']);
});

test('watchers that never agree: it stops, logs one error, and the others end on the state that stays', () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const store = new StateStore(initial);
  let [first, calls, last] = ['', 0, ''];
  const wants = (symbol: string) => (state: ChartState) => {
    calls++;
    if (state.symbol !== symbol && state.symbol !== 'FREE') {
      store.set({ ...state, symbol });
    }
  };
  store.watch(({ symbol }) => (first = symbol));
  store.watch(wants('ONE'));
  store.watch(wants('TWO'));
  store.watch(({ symbol }) => (last = symbol));
  store.set({ ...initial, symbol: 'MSFT' });
  expect(calls).toBeLessThan(300);
  expect(log).toHaveBeenCalledTimes(1);
  expect([first, last]).toEqual([store.current.symbol, store.current.symbol]);
  // The next change is told to everyone again.
  calls = 0;
  store.set({ ...initial, symbol: 'FREE' });
  expect([first, calls, last]).toEqual(['FREE', 2, 'FREE']);
  expect(log).toHaveBeenCalledTimes(1);
  log.mockRestore();
});
