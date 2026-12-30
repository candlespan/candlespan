import { expect, vi } from 'vitest';
import { Loader, type LoaderState } from '../../src/data/loader.ts';
import { SwitchingLoader } from '../../src/data/switching-loader.ts';
import type { Bar, ChartError } from '../../src/types.ts';
import { bar } from './bars.ts';
import { FakeDatafeed } from './fake-datafeed.ts';
import { flush, live, range } from './loader-setup.ts';

export const loading = { kind: 'loading' };

export function feedOf(id: string, ...pages: FakeDatafeed['pages']): FakeDatafeed {
  const feed = new FakeDatafeed();
  feed.info = { ...feed.info, id };
  feed.pages = pages;
  return feed;
}

/**
 * `view.oldest` is the time of the oldest bar that the chart needs, null as long as the last one is in view.
 * `seen` has what a consumer reads with every state: the state, whose info it is, and the times of the bars.
 */
export function setup(old: FakeDatafeed) {
  const seen: [LoaderState, string | undefined, number[]][] = [];
  const errors: ChartError[] = [];
  const replaced: number[][] = [];
  const onBars = vi.fn<(appended: number) => void>();
  const react = { onState: (_state: LoaderState) => {}, onReplace: () => {}, onError: () => {} }; // what the host does, set by a test
  const view = { oldest: Infinity };
  const times = (bars: readonly Bar[] = loader.bars) => bars.map((each) => each.time);
  const loader: SwitchingLoader = new SwitchingLoader((datafeed, events) => new Loader(datafeed, events), old, {
    onBars: (appended) => onBars(appended), // `from` has a test of its own
    onState: (state) => {
      seen.push([state, loader.symbol?.id, times()]);
      react.onState(state);
    },
    onError: (error) => {
      errors.push(error);
      react.onError();
    },
    onReplace: (before) => {
      replaced.push(times(before));
      react.onReplace();
    },
    oldestNeeded: () => view.oldest,
  });
  const states = () => seen.map(([state]) => state);
  return { old, loader, seen, states, errors, replaced, onBars, times, react, view };
}

/** A chart with the bars 1 and 2 of the feed OLD, live. */
export async function shown(...more: FakeDatafeed['pages']) {
  const t = setup(feedOf('OLD', range(1, 2), ...more));
  t.loader.load('AAPL', '1m');
  await flush();
  expect(t.states()).toEqual([loading, live]);
  t.old.emit(bar(2));
  t.seen.length = 0;
  t.onBars.mockClear();
  return t;
}

export const count = (feed: FakeDatafeed, call: string) => feed.calls.filter((each) => each === call).length;
