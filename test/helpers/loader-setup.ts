import { vi } from 'vitest';
import { Loader, type LoaderState } from '../../src/data/loader.ts';
import type { Bar, ChartError } from '../../src/types.ts';
import { bar } from './bars.ts';
import { FakeDatafeed } from './fake-datafeed.ts';

export const flush = () => vi.advanceTimersByTimeAsync(0);
export const tick = (seconds: number) => vi.advanceTimersByTimeAsync(seconds * 1000);
export const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => bar(from + i));

export function deferred() {
  let resolve!: (bars: Bar[]) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<Bar[]>((a, b) => {
    resolve = a;
    reject = b;
  });
  return { promise, resolve, reject };
}

export function setup(...pages: FakeDatafeed['pages']) {
  const feed = new FakeDatafeed();
  feed.pages = pages;
  const states: LoaderState[] = [];
  const errors: ChartError[] = [];
  const onBars = vi.fn<(appended: number, from?: number, before?: readonly Bar[]) => void>();
  const react = { onState: (_state: LoaderState) => {} }; // what the host does, set by a test
  const watching = new Set<(woke: boolean) => void>(); // the page, see browserPageLife
  const page = { ran: () => {} }; // what the page finds out when a bar comes, set by a test
  const events = {
    onBars,
    onState: (state: LoaderState) => {
      states.push(state);
      react.onState(state);
    },
    onError: (error: ChartError) => errors.push(error),
  };
  const loader = new Loader(feed, events, {
    watch(listener) {
      watching.add(listener);
      return () => watching.delete(listener);
    },
    ran: () => page.ran(),
  });
  const times = () => loader.bars.map((b) => b.time);
  const count = (call: string) => feed.calls.filter((c) => c === call).length;
  const tell = (woke: boolean) => watching.forEach((listener) => listener(woke));
  return { feed, loader, states, errors, onBars, react, times, count, watching, tell, page };
}

export async function loaded(...pages: FakeDatafeed['pages']) {
  const t = setup(...pages);
  t.loader.load('AAPL', '1m');
  await flush();
  return t;
}

export const live = { kind: 'ready', live: true };
export const stale = { kind: 'ready', live: false };
