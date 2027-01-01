// Which instrument the datafeed is asked for, when several have the same short name.
import { expect, test, vi } from 'vitest';
import { fromTradingViewDatafeed, type ForeignSymbol } from '../../../src/tradingview.ts';
import type { SymbolInfo } from '../../../src/types.ts';
import { FakeForeignDatafeed } from '../../helpers/fake-foreign-datafeed.ts';

const signal = new AbortController().signal;
const handlers = () => ({ onBar: vi.fn(), onDisconnect: vi.fn(), onReconnect: vi.fn() });

/** Two charts on one datafeed. The second one shows the same short name on another exchange. */
async function twoCharts(fields: (exchange: string) => Partial<ForeignSymbol>) {
  const feed = new FakeForeignDatafeed();
  const datafeed = fromTradingViewDatafeed(feed);
  const resolve = (exchange: string) => {
    feed.symbol = { ...feed.symbol, ...fields(exchange) };
    return datafeed.resolveSymbol(`${exchange}:AAPL`, signal);
  };
  const first = { symbol: await resolve('NASDAQ'), foreign: feed.symbol };
  const second = { symbol: await resolve('XETRA'), foreign: feed.symbol };
  return { feed, datafeed, first, second };
}

for (const [what, fields] of [
  ['a full name', (exchange: string) => ({ full_name: `${exchange}:AAPL` })],
  ['nothing but the short name', () => ({})],
] as const) {
  test(`with ${what}: a chart keeps its instrument when another chart shows one with the same short name`, async () => {
    const { feed, datafeed, first, second } = await twoCharts(fields);
    for (const { symbol } of [first, second]) {
      await datafeed.getBars({ symbol, interval: '1m', limit: 10 }, signal);
      datafeed.subscribeBars({ symbol, interval: '1m' }, handlers());
    }
    expect(feed.requests[0]!.symbol).toBe(first.foreign);
    expect(feed.requests.at(-1)!.symbol).toBe(second.foreign);
    expect(feed.subscriptions.map(({ symbol }) => symbol === first.foreign)).toEqual([true, false]);
  });
}

test('a copy that a wrapper passes on keeps what it was first used with', async () => {
  const { feed, datafeed, second } = await twoCharts(() => ({}));
  const copy = { ...second.symbol };
  const load = () => datafeed.getBars({ symbol: copy, interval: '1m', limit: 10 }, signal);
  await load();
  feed.symbol = { ...feed.symbol };
  await datafeed.resolveSymbol('LSE:AAPL', signal);
  await load();
  expect(feed.requests.at(-1)!.symbol).toBe(second.foreign);
});

test('the id is the ticker, else the full name, else the short name', async () => {
  const id = async (fields: Partial<ForeignSymbol>) => (await twoCharts(() => fields)).first.symbol.id;
  expect(await id({ ticker: 'us-1', full_name: 'NASDAQ:AAPL' })).toBe('us-1');
  expect(await id({ ticker: '', full_name: 'NASDAQ:AAPL' })).toBe('NASDAQ:AAPL');
  expect(await id({ full_name: '' })).toBe('AAPL');
});

test.each<[Partial<ForeignSymbol>, SymbolInfo['delayed']]>([
  [{ data_status: 'delayed_streaming', delay: 900 }, 900_000],
  [{ data_status: 'delayed_streaming' }, true],
  [{ data_status: 'endofday' }, 'end-of-day'],
  [{ delay: 900 }, 900_000],
  [{ delay: -1 }, 'end-of-day'],
  [{ data_status: 'streaming', delay: 0 }, false],
  [{}, false],
])('the chart learns that the prices are delayed: %j', async (fields, delayed) => {
  const { first } = await twoCharts(() => fields);
  expect(first.symbol.delayed).toBe(delayed);
});
