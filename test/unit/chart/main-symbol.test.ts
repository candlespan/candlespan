import { expect, test, vi } from 'vitest';
import { MainSymbol, type MainSymbolChart } from '../../../src/chart/main-symbol.ts';
import type { LoaderState } from '../../../src/data/loader.ts';

const READY: LoaderState = { kind: 'ready', live: true };

/** Around it is only a list of calls, and `on` does something in the middle of one. */
function setup({ isStarted = true } = {}) {
  const calls: string[] = [];
  const on: Record<string, (() => void) | undefined> = {};
  const chart = { symbol: 'A', interval: '1D' as const, datafeed: {} as never, destroyed: false };
  const call = (name: string) => () => {
    calls.push(name);
    const run = on[name];
    on[name] = undefined; // once
    run?.();
  };
  const main: MainSymbol = new MainSymbol({
    options: () => chart,
    loader: {
      load: (symbol, interval, _datafeed, fresh) => call(`load ${symbol} ${interval}${fresh ? ' fresh' : ''}`)(),
      reload: call('reload'),
    },
    others: {
      now: { wait: call('wait') },
      stateChanged: (before, { kind }, replaced) => call(`others ${before?.kind} ${kind} ${replaced}`)(),
    } as MainSymbolChart['others'],
    scope: { follow: (symbol) => call(`scope ${symbol}`)() },
    picture: {
      clear: call('clear'),
      showTexts: call('texts'),
      showState: call('state'),
      invalidate: call('invalidate'),
      barsReplaced: call('replaced'),
    },
    reset: call('reset'),
    end: (changed) => call(`end ${changed}`)(),
    publish: () => call(`publish ${main.state.kind}`)(),
    isDestroyed: () => chart.destroyed,
  });
  if (isStarted) {
    main.start();
  }
  const take = () => calls.splice(0).join(', ');
  if (isStarted) {
    take();
  }
  return { main, chart, on, take };
}

test('the first load ends nothing that is held, and until then another symbol is only noted', () => {
  const { main, chart, take } = setup({ isStarted: false });
  chart.symbol = 'B';
  main.load('symbol');
  expect(take()).toBe('wait, scope B');
  main.start();
  expect(take()).toBe('reset, scope B, wait, clear, load B 1D, texts, invalidate');
});

test('another symbol: what belongs to the old one is gone before the load', () => {
  const { main, chart, take } = setup();
  main.told(READY);
  take();
  chart.symbol = 'B';
  main.load('symbol');
  expect(take()).toBe('reset, end symbol, scope B, wait, clear, load B 1D, texts, invalidate');
  expect(main.state).toEqual({ kind: 'loading' });
});

test('whoever hears of it and chooses a third one gets one load with that, and a reload meanwhile asks for everything', () => {
  const { main, chart, on, take } = setup();
  chart.symbol = 'B';
  on['scope B'] = () => {
    expect(main.clearing).toBe(true);
    main.told(READY); // still of the old symbol
    main.reload();
    chart.symbol = 'C';
    main.load('symbol');
  };
  main.load('symbol');
  expect(take()).toBe('reset, end symbol, scope B, wait, scope C, wait, clear, load C 1D fresh, texts, invalidate');
  main.load('interval');
  expect(take()).toContain('load C 1D, ');
  main.reload();
  expect(take()).toBe('reload');
});

test('one part that throws keeps neither this load nor the next one from its symbol', () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  const { main, chart, on, take } = setup();
  chart.symbol = 'B';
  on.wait = () => {
    throw new Error('no');
  };
  main.load('symbol');
  expect(take()).toBe('reset, end symbol, scope B, wait, clear, load B 1D, texts, invalidate');
  expect([main.clearing, error.mock.calls.length]).toEqual([false, 1]);
  error.mockRestore();
  chart.symbol = 'C';
  main.load('symbol');
  expect(take()).toContain('load C');
});

test('destroyed by one that hears of it: nothing is loaded, or nothing is shown after the load', () => {
  for (const [when, last] of [
    ['clear', 'clear'],
    ['load A 1D', 'load A 1D'],
  ] as const) {
    const { main, chart, on, take } = setup();
    on[when] = () => void (chart.destroyed = true);
    main.load('interval');
    expect(take().split(', ').at(-1)).toBe(last);
    main.load('symbol');
    expect(take()).toBe('');
  }
});

test('a new state is shown and told, and bars that were replaced are drawn before that', () => {
  const { main, take } = setup();
  main.told(READY);
  expect(take()).toBe('state, invalidate, publish ready, others loading ready false');
  main.replaced();
  main.told(READY);
  expect(take()).toBe('state, replaced, publish ready, invalidate, others ready ready true');
  main.told(READY);
  expect(take()).toBe('state, invalidate, publish ready, others ready ready false');
});

test('a page that hears of a state and chooses another symbol: the others hear only of the new one', () => {
  const { main, on, take } = setup();
  on['publish ready'] = () => main.load('symbol');
  main.told(READY);
  expect(take()).not.toContain('others');
});
