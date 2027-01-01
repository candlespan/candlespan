// The sample of docs/tradingview.md that passes on a lost connection, run as it stands there.
import { transform } from 'sucrase';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Loader, type LoaderState } from '../../../src/data/loader.ts';
import { fromTradingViewDatafeed, type ForeignDatafeed } from '../../../src/tradingview.ts';
import type { Datafeed } from '../../../src/types.ts';
import { bar } from '../../helpers/bars.ts';
import { documents, samplesOf } from '../../helpers/documents.ts';
import { FakeForeignDatafeed } from '../../helpers/fake-foreign-datafeed.ts';
import { flush, live, stale, tick } from '../../helpers/loader-setup.ts';

const MINUTE = 60_000;

beforeEach(() => void vi.useFakeTimers({ now: 10 * MINUTE }));
afterEach(() => void vi.useRealTimers());

type Connection = EventTarget & { isLost: boolean };
const { code } = samplesOf(documents.find(({ path }) => path === 'docs/tradingview.md')!).find(({ code }) =>
  code.includes('withConnection'),
)!;
const withConnection = new Function(
  'fromTradingViewDatafeed',
  `${transform(code.replace(/^import .*$/gm, '').replace('export ', ''), { transforms: ['typescript'] }).code}; return withConnection`,
)(fromTradingViewDatafeed) as (existing: ForeignDatafeed, connection: Connection) => Datafeed;

async function loaded(isLost = false) {
  const feed = new FakeForeignDatafeed();
  const connection: Connection = Object.assign(new EventTarget(), { isLost });
  const onError = vi.fn();
  const states: LoaderState[] = [];
  const loader = new Loader(withConnection(feed, connection), {
    onBars() {},
    onState: (state) => void states.push(state),
    onError,
  });
  feed.answers = [[[bar(9 * MINUTE), bar(10 * MINUTE)]]];
  loader.load('AAPL', '1m');
  await flush();
  feed.subscriptions[0]?.onTick(bar(10 * MINUTE, 101));
  await flush();
  return { feed, connection, loader, onError, state: () => states.at(-1) };
}

test('a lost connection is told at once, and what was missed is there when it is back', async () => {
  const { feed, connection, loader, onError, state } = await loaded();
  expect(state()).toMatchObject(live);
  connection.dispatchEvent(new Event('lost'));
  expect(state()).toMatchObject(stale);
  await tick(120);
  feed.answers = [[[9, 10, 11, 12].map((minute) => bar(minute * MINUTE))]];
  connection.dispatchEvent(new Event('back'));
  feed.subscriptions[0]!.onTick(bar(12 * MINUTE, 103));
  await tick(1);
  expect(state()).toMatchObject(live);
  expect(loader.bars.map(({ time }) => time / MINUTE)).toEqual([9, 10, 11, 12]);
  expect(loader.bars.at(-1)!.close).toBe(103);
  expect(onError).not.toHaveBeenCalled();
});

test('one that is lost from the start is no live one, and nothing is heard after the end', async () => {
  const { feed, connection, loader, state } = await loaded(true);
  expect(state()).toMatchObject(stale);
  loader.destroy();
  expect(feed.unsubscribed).toHaveLength(1);
  const { length } = feed.calls;
  connection.dispatchEvent(new Event('back'));
  await tick(1);
  expect(feed.calls).toHaveLength(length);
});
