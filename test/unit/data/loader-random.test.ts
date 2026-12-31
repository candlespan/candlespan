import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Loader, type LoaderState } from '../../../src/data/loader.ts';
import { SwitchingLoader } from '../../../src/data/switching-loader.ts';
import { flush, live, tick } from '../../helpers/loader-setup.ts';
import { numbers } from '../../helpers/numbers.ts';
import { raise, TrueFeed, Truth } from '../../helpers/true-feed.ts';

// Anything that a datafeed can do, at random, against what is true. SEEDS=1-5000 npx vitest run test/unit/data/loader-random.test.ts

const [firstSeed, lastSeed] = (process.env.SEEDS ?? '1-200').split('-').map(Number) as [number, number];
const M = 60_000;

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function run(seed: number): Promise<void> {
  vi.setSystemTime(1050 * M);
  const pick = numbers(seed);
  const truths = { A: new Truth('A', pick(1, 120)), B: new Truth('B', pick(1, 30)) };
  let feed = new TrueFeed(truths, pick);
  const feeds = [feed];
  let state: LoaderState = { kind: 'loading' };
  const loader = new SwitchingLoader((datafeed, events) => new Loader(datafeed, events), feed, {
    onBars() {},
    onReplace() {},
    onState: (next) => void (state = next),
    onError() {},
    oldestNeeded: () => Infinity,
  });
  const log: string[] = [];
  const actions: Record<string, () => unknown> = {
    price: () => feed.trade(feed.truth.minute),
    close: () => feed.trade(feed.truth.minute, true),
    next: () => feed.trade(feed.truth.minute + 1),
    'next after a quiet minute': () => feed.trade(feed.truth.minute + 2),
    correction: () => {
      const minute = some();
      feed.trade(minute, pick(0, 1) === 1, isKnownLate(minute));
    },
    'close late': () => {
      const minute = some();
      if (isKnownLate(minute)) {
        feed.send(minute, true);
      }
    },
    'correction in the history alone': () => {
      const minute = some();
      // Of the newest one the stream would tell.
      if (minute < feed.truth.minute) {
        feed.trade(minute, false, false);
      }
    },
    repeat: () => {
      const minute = some();
      if (isKnownLate(minute)) {
        feed.repeat(minute);
      }
    },
    'wrong order': () => {
      const { truth } = feed;
      feed.trade(truth.minute + 1, false, false);
      feed.trade(truth.minute + 1);
      feed.send(truth.minute - 1);
    },
    'broken bar': () =>
      feed.isConnected && !feed.isMute && feed.handlers?.onBar({ ...feed.truth.bar(feed.truth.minute), low: NaN }),
    disconnect: () => feed.disconnect(),
    reconnect: () => feed.reconnect(),
    mute: () => feed.mute(),
    unmute: async () => {
      if (!feed.isMute) {
        return;
      }
      // Shorter pauses than this one are the datafeed's to tell of.
      feed.trade(feed.truth.minute + 1);
      await tick(31);
      check();
      feed.isMute = false;
      feed.trade(feed.truth.minute + 1);
    },
    history: () =>
      (feed.mode = (['good', 'good', 'good', 'down', 'down', 'late', 'late', 'broken'] as const)[pick(0, 7)]!),
    slow: () => (feed.isSlow = !feed.isSlow),
    subscriptions: () => (feed.refuses = pick(0, 2) === 0),
    older: () => loader.needOlder(),
    trim: () => loader.bars.length > 30 && loader.dropOldest(pick(1, 25)),
    'start over': () => {
      const how = pick(0, 6);
      if (how === 0) {
        feed.open(feed.name);
        loader.reload();
      }
      if (how === 1) {
        open(pick(0, 1) ? 'A' : 'B', feed);
      }
      if (how !== 2) {
        return;
      }
      const next = new TrueFeed(truths, pick);
      feeds.push(next);
      if (pick(0, 1)) {
        return open('A', next);
      }
      next.open(feed.name);
      feed = next;
      loader.reload(next);
    },
    'a gap that the history is late for': async () => {
      feed.disconnect();
      for (let i = pick(1, 5); i > 0; i--) {
        feed.trade(feed.truth.minute + 1);
      }
      feed.mode = 'late';
      feed.isMute = false;
      feed.reconnect();
      feed.trade(feed.truth.minute + pick(0, 2));
      await tick(8);
    },
  };
  const often = [
    'price',
    'price',
    'price',
    'next',
    'next',
    'next',
    'next',
    'close',
    'correction',
    'correction',
    'close late',
    'repeat',
    'repeat',
    'reconnect',
    'reconnect',
    'unmute',
    'history',
    'history',
    'trim',
    'older',
  ];
  const names = [...Object.keys(actions), ...often, ...often];
  /** One of the last minutes that have traded. */
  function some(): number {
    const all = [...feed.truth.versions.keys()].sort((a, b) => a - b);
    return all[Math.max(0, all.length - 1 - pick(0, pick(0, 3) ? 5 : 90))]!;
  }
  /** Until the newest bar comes after a break, a message for the last bar of the chart, or for a later one, looks like the newest bar. */
  function isKnownLate(minute: number): boolean {
    return feed.isBack || minute * M < (loader.bars.at(-1)?.time ?? 0);
  }
  function open(name: 'A' | 'B', next: TrueFeed) {
    feed = next;
    feed.open(name);
    loader.load(name, '1m', next);
  }

  function check() {
    const { truth } = feed;
    const isLive = state.kind === 'ready' && state.live;
    const end = (loader.bars.at(-1)?.time ?? 0) / M;
    if (isLive) {
      feed.settled(end);
    }
    feed.taken(end);
    const minutes = new Set(loader.bars.map(({ time }) => time / M));
    for (const each of loader.bars) {
      const minute = each.time / M;
      const version = each.volume!;
      const fail = (reason: string) => {
        throw new Error(`the bar of ${minute} has version ${version}, ${reason}`);
      };
      if (each.close !== truth.bar(minute, version).close) {
        fail(`and its price is ${each.close}`);
      }
      if (version < (truth.shown.get(minute) ?? 0)) {
        fail(`after ${truth.shown.get(minute)} was shown`);
      }
      raise(truth.shown, minute, version);
      if (!isLive) {
        continue;
      }
      if (version < (truth.heard.get(minute) ?? 0)) {
        fail(`and ${truth.heard.get(minute)} was told`);
      }
      if (truth.closed.get(minute) === version && !each.closed) {
        fail('and was closed');
      }
    }
    for (const minute of [...truth.closed.keys()]) {
      if (!minutes.has(minute)) {
        truth.closed.delete(minute);
      }
    }
    for (const minute of [...feed.said.keys()]) {
      if (!minutes.has(minute) && loader.bars.length && minute < loader.bars[0]!.time / M) {
        feed.said.delete(minute);
      }
    }
    if (!isLive) {
      return;
    }
    const [from, to] = [loader.bars[0]!.time / M, loader.bars.at(-1)!.time / M];
    const missing = [...truth.versions.keys()].filter((minute) => minute > from && minute < to && !minutes.has(minute));
    if (!feed.isLate && missing.length) {
      throw new Error(`${missing.join(', ')} are missing`);
    }
  }

  try {
    open('A', feed);
    for (let step = 0; step < 120; step++) {
      const name = names[pick(0, names.length - 1)]!;
      log.push(name);
      await actions[name]!();
      const seconds = [0, 0, 0, 0, 0.5, 1, 3, 8][pick(0, 7)]!;
      if (seconds) {
        log.push(`${seconds} s`);
      }
      await (seconds ? tick(seconds) : flush());
      check();
    }
    log.push('all good again');
    Object.assign(feed, { mode: 'good', isSlow: false, refuses: false, isMute: false });
    await tick(61);
    feed.reconnect();
    await tick(31);
    feed.trade(feed.truth.minute + 1);
    await tick(31);
    feed.trade(feed.truth.minute + 1);
    await tick(31);
    check();
    expect([state, loader.bars.at(-1)!.time / M, feed.isLate]).toEqual([live, feed.truth.minute, false]);
    loader.destroy();
    expect([vi.getTimerCount(), ...feeds.map(({ subscriptions }) => subscriptions)]).toEqual([
      0,
      ...feeds.map(() => 0),
    ]);
  } catch (error) {
    throw new Error(
      `seed ${seed}, after ${log.slice(process.env.SEEDS ? 0 : -25).join(', ')}: ${(error as Error).message}`,
      { cause: error },
    );
  }
}

test(
  `a chart that says it is live has what is true, seeds ${firstSeed} to ${lastSeed}`,
  { timeout: 600_000 },
  async () => {
    for (let seed = firstSeed; seed <= lastSeed; seed++) {
      await run(seed);
    }
  },
);
