import { expect, test, vi } from 'vitest';
import {
  fromTradingViewDatafeed,
  searchFromTradingViewDatafeed,
  type ForeignDatafeed,
  type ForeignSearchItem,
} from '../../../src/tradingview.ts';
import { FakeForeignDatafeed } from '../../helpers/fake-foreign-datafeed.ts';

const signal = new AbortController().signal;

/** A datafeed that searches with this method. */
function feedWith(searchSymbols: Required<ForeignDatafeed>['searchSymbols']) {
  return Object.assign(new FakeForeignDatafeed(), { searchSymbols });
}

test('ticker, else full name, else symbol', async () => {
  const items: ForeignSearchItem[] = [
    { symbol: 'AAPL', ticker: 'us-1', full_name: 'NASDAQ:AAPL', exchange: 'NASDAQ', description: 'Apple Inc.' },
    { symbol: 'AAPL', full_name: 'XETRA:AAPL', exchange: 'XETRA', description: 'Apple in Frankfurt' },
    { symbol: 'AAPL', ticker: '', full_name: '', exchange: '', description: '' },
  ];
  const searchSymbols = vi.fn((_text, _exchange, _type, onResult) => onResult(items));
  const found = await searchFromTradingViewDatafeed(feedWith(searchSymbols))('aapl', signal);
  expect(found).toEqual([
    { symbol: 'us-1', name: 'AAPL', exchange: 'NASDAQ', description: 'Apple Inc.' },
    { symbol: 'XETRA:AAPL', name: 'AAPL', exchange: 'XETRA', description: 'Apple in Frankfurt' },
    { symbol: 'AAPL', name: 'AAPL', exchange: '', description: '' },
  ]);
  // On any exchange and of any type.
  expect(searchSymbols.mock.calls).toEqual([['aapl', '', '', expect.any(Function)]]);
});

test('the method is called on its datafeed, and may answer later', async () => {
  const feed = feedWith(function (this: unknown, _text, _exchange, _type, onResult) {
    if (this === feed) {
      setTimeout(() => onResult([{ symbol: 'MSFT' }]));
    }
  });
  expect(await searchFromTradingViewDatafeed(feed)('ms', signal)).toEqual([{ symbol: 'MSFT', name: 'MSFT' }]);
});

test('the search waits for onReady, which is called once for a datafeed: also with charts, and again after a failure', async () => {
  const feed = feedWith((_text, _exchange, _type, onResult) => {
    calls.push('search');
    onResult([]);
  });
  const { calls, onReady } = feed;
  Object.assign(feed, {
    onReady() {
      calls.push('fails');
      throw new Error('down');
    },
  });
  const search = searchFromTradingViewDatafeed(feed);
  await expect(search('a', signal)).rejects.toThrow('down');
  feed.onReady = onReady;
  await Promise.all([search('a', signal), fromTradingViewDatafeed(feed).resolveSymbol('A', signal)]);
  await searchFromTradingViewDatafeed(feed)('b', signal);
  await fromTradingViewDatafeed(feed).resolveSymbol('B', signal);
  expect(calls.slice(0, 2)).toEqual(['fails', 'ready']);
  expect(calls.slice(2).sort()).toEqual(['resolve A', 'resolve B', 'search', 'search']);
});

test('a datafeed without the method, one that throws, and one that never answers', async () => {
  const search = searchFromTradingViewDatafeed(new FakeForeignDatafeed() as never);
  await expect(search('a', signal)).rejects.toThrow('The datafeed has no method "searchSymbols"');
  const throwing = [
    () => {
      throw new Error('down');
    },
    async () => {
      throw new Error('down');
    },
  ];
  for (const each of throwing) {
    await expect(searchFromTradingViewDatafeed(feedWith(each))('a', signal)).rejects.toThrow('down');
  }
  const controller = new AbortController();
  const never = searchFromTradingViewDatafeed(feedWith(() => {}))('a', controller.signal);
  controller.abort();
  await expect(never).rejects.toMatchObject({ name: 'AbortError' });
});

test('an item that is none and an answer that is no list are left to the symbol search, which reports them', async () => {
  const answered = (answer: unknown) =>
    searchFromTradingViewDatafeed(
      feedWith((_text, _exchange, _type, onResult) => onResult(answer as ForeignSearchItem[])),
    )('a', signal);
  expect(await answered([{ symbol: 'A', ticker: 'X:A' }, null])).toEqual([{ symbol: 'X:A', name: 'A' }, {}]);
  for (const answer of [null, undefined, { items: [] }]) {
    expect(await answered(answer)).toBe(answer);
  }
});
