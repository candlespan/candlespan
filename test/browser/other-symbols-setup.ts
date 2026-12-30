import { expect, type Page } from '@playwright/test';
import type { loads, ManyFeed } from '../helpers/others.ts';
import { exposeContext, open } from './chart-setup.ts';
import type { MountOptions } from './page.ts';

declare global {
  interface Window {
    feed: ManyFeed; // of the chart
    own: ManyFeed; // of a symbol that has one of its own
    others: ReturnType<typeof loads>;
    log: string[]; // the calls of window.feed
  }
}

interface Setup {
  follow?: string[]; // symbols with the datafeed of the chart. Default: SPX
  own?: string[]; // those with window.own
  symbol?: string;
  options?: MountOptions;
}

/** A chart in window.chart, minutes of AAPL, with a module that loads other symbols. */
export async function mountOthers(
  page: Page,
  { follow = ['SPX'], own = [], symbol = 'AAPL', options = {} }: Setup = {},
): Promise<void> {
  await exposeContext(page);
  await open(page);
  await page.evaluate(
    ({ follow, own, symbol, options }) => {
      const { harness } = window;
      window.feed = new harness.ManyFeed();
      window.log = window.feed.log;
      window.own = new harness.ManyFeed();
      window.others = harness.loads(
        Object.fromEntries([...follow.map((name) => [name, undefined]), ...own.map((name) => [name, window.own])]),
      );
      const chart = { symbol, interval: '1m', datafeed: window.feed, modules: [window.others] } as const;
      window.chart = harness.mount({ ...options, chart });
    },
    { follow, own, symbol, options },
  );
}

/** Until this symbol has bars that move. */
export const expectLive = (page: Page, symbol = 'SPX') =>
  expect.poll(() => page.evaluate((symbol) => window.others.loaded[symbol]!.live, symbol)).toBe(true);

export const log = (page: Page) => page.evaluate(() => window.log);

/** The log from here on. */
export const clearLog = (page: Page) => page.evaluate(() => void (window.log.length = 0));

export const errors = (page: Page) =>
  page.evaluate(() => window.chart.errors.map(({ code, module, message }) => ({ code, module, message })));
