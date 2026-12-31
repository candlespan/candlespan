import { expect, test } from 'vitest';
import { fetchGap } from '../../../src/data/gap-repair.ts';
import { NewerPage, StalePage, type HistorySource } from '../../../src/data/history-source.ts';
import { ChartError, type Bar } from '../../../src/types.ts';
import { range } from '../../helpers/loader-setup.ts';

function source(...pages: (Bar[] | Error)[]) {
  const requests: (number | undefined)[] = [];
  const limits: (number | undefined)[] = [];
  const history: HistorySource = {
    page: async (_signal, before, limit) => {
      requests.push(before);
      limits.push(limit);
      const page = pages.shift() ?? [];
      if (page instanceof Error) {
        throw page;
      }
      return page;
    },
  };
  return { history, requests, limits };
}

const { signal } = new AbortController();

test('pages back until the known bar', async () => {
  const s = source(range(8, 9), range(6, 7), range(4, 5));
  expect(await fetchGap(s.history, 5, signal)).toEqual({ connected: true, bars: range(4, 9) });
  expect(s.requests).toEqual([undefined, 8, 6]);
});

test('pages that never reach the known bar do not connect', async () => {
  const s = source(range(8, 9));
  expect(await fetchGap(s.history, 5, signal)).toEqual({ connected: false, bars: range(8, 9) });
  expect(s.requests).toEqual([undefined, 8]);
});

test('without a known bar one page is enough', async () => {
  const s = source(range(8, 9));
  expect(await fetchGap(s.history, undefined, signal)).toEqual({ connected: false, bars: range(8, 9) });
  expect(s.requests).toEqual([undefined]);
  expect(await fetchGap(source().history, undefined, signal)).toEqual({ connected: false, bars: [] });
});

test('only the newest page is small, and only when bars are loaded', async () => {
  const s = source(range(8, 9), range(6, 7), range(4, 5));
  await fetchGap(s.history, 5, signal);
  expect(s.limits).toEqual([100, undefined, undefined]);
  const empty = source(range(8, 9));
  await fetchGap(empty.history, undefined, signal);
  expect(empty.limits).toEqual([undefined]);
});

test.each([
  ['is empty', []],
  ['ends before the known bar', range(1, 4)],
  ['the datafeed itself finds stale', new StalePage()],
])('a small page that %s: the full one decides', async (_, small) => {
  const s = source(small, range(6, 9), range(4, 5));
  expect(await fetchGap(s.history, 5, signal)).toEqual({ connected: true, bars: range(4, 9) });
  expect([s.requests, s.limits]).toEqual([
    [undefined, undefined, 6],
    [100, undefined, undefined],
  ]);

  for (const stale of [[], range(1, 4)]) {
    const twice = source(small, stale, range(4, 9));
    await expect(fetchGap(twice.history, 5, signal)).rejects.toMatchObject({ code: 'invalid-data' });
    expect(twice.requests).toHaveLength(2);
  }
});

test('a full page may lack the last loaded bar, but not the one before it', async () => {
  const s = source(range(8, 9), range(6, 9), range(4, 5));
  expect(await fetchGap(s.history, 10, signal, 5, true, 9)).toEqual({ connected: true, bars: range(4, 9) });
  expect(s.limits).toEqual([100, undefined, undefined]);
  await expect(fetchGap(source([], range(5, 8)).history, 10, signal, 5, true, 9)).rejects.toThrow(StalePage);
});

const down = new ChartError('datafeed', 'down');
const broken = new ChartError('invalid-data', 'broken');

test.each([down, broken])('a small page that fails is not followed by a request without a pause: %s', async (error) => {
  const s = source(error, range(4, 9));
  await expect(fetchGap(s.history, 5, signal)).rejects.toBe(error);
  expect(await fetchGap(s.history, 5, signal, 5, false)).toEqual({ connected: true, bars: range(4, 9) });
  expect(s.limits).toEqual([100, undefined]);
});

test('an older page that fails fails the repair, but one with only newer bars ends the paging', async () => {
  await expect(fetchGap(source(range(8, 9), down).history, 5, signal)).rejects.toBe(down);
  const s = source(range(8, 9), new NewerPage());
  expect(await fetchGap(s.history, 5, signal)).toEqual({ connected: false, bars: range(8, 9) });
});

test('pages back until an earlier bar than the last known one', async () => {
  const s = source(range(8, 9), range(6, 7), range(4, 5));
  expect(await fetchGap(s.history, 8, signal, 5)).toEqual({ connected: true, bars: range(4, 9) });
  const stale = source(range(5, 7), range(6, 7), range(4, 5));
  await expect(fetchGap(stale.history, 8, signal, 5)).rejects.toMatchObject({ code: 'invalid-data' });
});

test('gives up connecting after 20 pages', async () => {
  const pages = (count: number) => Array.from({ length: count }, (_, i) => range(100 - 2 * i, 101 - 2 * i));
  const short = source(...pages(30));
  expect(await fetchGap(short.history, 62, signal)).toEqual({ connected: true, bars: range(62, 101) });
  expect(short.requests).toHaveLength(20);
  const long = source(...pages(30));
  expect(await fetchGap(long.history, 61, signal)).toEqual({ connected: false, bars: range(62, 101) });
  expect(long.requests).toHaveLength(20);
});

test.each([
  ['a small page', [range(8, 9)]],
  ['an empty small page', [[]]],
  ['a small page that fails', [down]],
  ['the full page after it', [[], range(8, 9)]],
  ['an older page', [range(8, 9), range(6, 7)]],
])('stops paging once aborted: during %s', async (_, pages) => {
  const controller = new AbortController();
  const { history, requests } = source(...pages, range(4, 7));
  const page: HistorySource['page'] = (...request) => {
    const answer = history.page(...request);
    if (requests.length === pages.length) {
      controller.abort();
    }
    return answer;
  };
  await expect(fetchGap({ page }, 5, controller.signal)).rejects.toThrow();
  expect(requests).toHaveLength(pages.length);
});
