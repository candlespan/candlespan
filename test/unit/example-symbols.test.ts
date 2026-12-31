import { afterEach, expect, test, vi } from 'vitest';
import { createSymbolSearch } from '../../examples/symbols.ts';

const pair = (base: string, change: object = {}) => ({
  symbol: `${base}USDT`,
  status: 'TRADING',
  baseAsset: base,
  quoteAsset: 'USDT',
  ...change,
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Binance with one answer after the other, the last one again and again. An aborted request rejects, as in a browser. */
function setup(...answers: unknown[]) {
  const fetch = vi.fn(async (_url: string, { signal }: { signal: AbortSignal }) => {
    const answer = answers.length > 1 ? answers.shift() : answers[0];
    await new Promise((resolve) => setTimeout(resolve));
    signal.throwIfAborted();
    if (answer instanceof Error) {
      throw answer;
    }
    return answer instanceof Response ? answer : new Response(JSON.stringify(answer));
  });
  const search = createSymbolSearch({ fetch: fetch as unknown as typeof globalThis.fetch });
  const find = async (text: string, signal = new AbortController().signal) =>
    (await search(text, signal)).map(({ symbol }) => symbol);
  return { fetch, search, find };
}

test('search: prefix first, then the rest, at most 50, case does not matter', async () => {
  const many = Array.from({ length: 60 }, (_, i) => pair(`A${i}`));
  const { search, find } = setup({
    symbols: [pair('WETH'), pair('ETH'), pair('BTC'), pair('STETH'), pair('ETHFI'), ...many],
  });
  expect(await find('eTh')).toEqual(['ETHUSDT', 'ETHFIUSDT', 'WETHUSDT', 'STETHUSDT']);
  expect(await find('nothing')).toEqual([]);
  expect(await find('usdt')).toHaveLength(50);
  const [first, ...others] = await find('a');
  expect([first, others.length]).toEqual(['A0USDT', 49]);
  expect(await search('BTC', new AbortController().signal)).toEqual([
    { symbol: 'BTCUSDT', description: 'BTC / USDT', exchange: 'Binance' },
  ]);
});

test('the list is loaded once, also for two searches at the same time', async () => {
  const { fetch, find } = setup({ symbols: [pair('BTC'), pair('ETH')] });
  expect(fetch).not.toHaveBeenCalled();
  expect(await Promise.all([find('btc'), find('eth')])).toEqual([['BTCUSDT'], ['ETHUSDT']]);
  expect(await find('usdt')).toEqual(['BTCUSDT', 'ETHUSDT']);
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    'https://data-api.binance.vision/api/v3/exchangeInfo?symbolStatus=TRADING&showPermissionSets=false',
  ]);
});

test('a failure is retried by the next search, and an aborted search does not spoil the list', async () => {
  const limited = new Response('{}', { status: 429 });
  const { fetch, find } = setup(new TypeError('Failed to fetch'), limited, { symbols: [pair('BTC')] });
  await expect(find('btc')).rejects.toThrow('Cannot read Binance');
  await expect(find('btc')).rejects.toThrow('rate limit (HTTP 429)');
  const controller = new AbortController();
  const aborted = find('b', controller.signal).catch(() => {});
  controller.abort();
  expect(await find('btc')).toEqual(['BTCUSDT']);
  await aborted;
  expect(await find('btc')).toEqual(['BTCUSDT']);
  expect(fetch).toHaveBeenCalledTimes(3);
});

test('a request that hangs ends after a minute, and the next search sends a new one', async () => {
  vi.useFakeTimers();
  // The fake timers leave this one alone.
  vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
    const controller = new AbortController();
    setTimeout(() => controller.abort(new DOMException('too slow', 'TimeoutError')), ms);
    return controller.signal;
  });
  const fetch = vi.fn(
    (_url: string, { signal }: { signal: AbortSignal }) =>
      new Promise<Response>((_, reject) => signal.addEventListener('abort', () => reject(signal.reason))),
  );
  const search = createSymbolSearch({ fetch: fetch as unknown as typeof globalThis.fetch });
  const find = () => search('btc', new AbortController().signal);
  const waiting = Promise.all([find(), find()].map((each) => expect(each).rejects.toThrow('too slow')));
  await vi.advanceTimersByTimeAsync(60_000);
  await waiting;
  expect(fetch).toHaveBeenCalledTimes(1);
  fetch.mockResolvedValue(new Response(JSON.stringify({ symbols: [pair('BTC')] })));
  expect(await find()).toHaveLength(1);
});

test('pairs that do not trade and entries of a wrong shape are left out', async () => {
  const wrong = [
    null,
    5,
    'BTCUSDT',
    {},
    pair('A', { symbol: 7 }),
    pair('B', { symbol: '' }),
    pair('C', { baseAsset: null }),
    pair('D', { quoteAsset: 1 }),
  ];
  const { find } = setup({
    symbols: [...wrong, pair('LUNA', { status: 'BREAK' }), pair('E', { status: undefined }), pair('BTC')],
  });
  expect(await find('')).toEqual(['BTCUSDT']);
});

test.each([
  ['no object', null, 'no list'],
  ['no list', { symbols: {} }, 'no list'],
  ['nothing that trades', { symbols: [pair('LUNA', { status: 'BREAK' })] }, 'no pair that trades'],
])('an answer with %s is a failure, and not "no symbols found" from then on', async (_, answer, reason) => {
  const { find } = setup(answer, { symbols: [pair('BTC')] });
  await expect(find('btc')).rejects.toThrow(reason);
  expect(await find('btc')).toEqual(['BTCUSDT']);
});
