import type { Page } from '@playwright/test';
import type { SymbolMatch, SymbolSearchOptions } from '../../src/symbol-search.ts';
import type { ChartState } from '../../src/types.ts';
import type { Asked } from '../helpers/fake-search.ts';
import { nextFrame, open } from './chart-setup.ts';
import type { MountOptions } from './page.ts';

interface SearchApi {
  open(): void;
  update(options: Partial<SymbolSearchOptions>): void;
}

declare global {
  interface Window {
    asked: Asked[]; // the searches so far
    searchModule: ReturnType<Window['harness']['symbolSearch']>;
    searchApi: SearchApi;
  }
}

export const AAPL: SymbolMatch = { symbol: 'NASDAQ:AAPL', name: 'AAPL', description: 'Apple Inc.', exchange: 'NASDAQ' };
export const XETRA: SymbolMatch = { symbol: 'XETRA:AAPL', name: 'AAPL', description: 'Apple Inc.', exchange: 'XETRA' };
export const MSFT: SymbolMatch = { symbol: 'NASDAQ:MSFT', name: 'MSFT', description: 'Microsoft', exchange: 'NASDAQ' };

export type SearchSetup = MountOptions & {
  search?: Pick<SymbolSearchOptions, 'limit' | 'placeholder' | 'delay'>;
  polish?: boolean;
};

/**
 * A chart with the search module in window.chart. It starts with NASDAQ:TSLA. The name of a symbol is what follows the
 * colon, and GONE cannot be resolved. Reports to the page are in window.states.
 */
export async function mountSearch(page: Page, { search = {}, polish, ...options }: SearchSetup = {}): Promise<void> {
  await open(page);
  await page.evaluate(
    ({ search, polish, options }) => {
      const { harness } = window;
      const feed = new harness.FakeDatafeed();
      feed.resolveSymbol = async (symbol) => {
        feed.calls.push(`resolve ${symbol}`);
        if (symbol === 'GONE') {
          throw new Error('Unknown symbol');
        }
        return { ...feed.info, id: symbol, name: symbol.split(':').at(-1)! };
      };
      feed.getBars = async ({ before }) =>
        before === undefined ? harness.generateBars(120, { step: 86_400_000 }) : [];
      const server = harness.fakeSearch();
      window.asked = server.asked;
      window.searchModule = harness.symbolSearch({ search: server.search, delay: 10, ...search });
      window.states = [];
      const chart = {
        symbol: 'NASDAQ:TSLA',
        datafeed: feed,
        onChange: (state: ChartState) => void window.states.push(state),
        ...options.chart,
        modules: [
          window.searchModule,
          ...(polish ? [harness.language(harness.pl)] : []),
          ...(options.chart?.modules ?? []),
        ],
      };
      window.chart = { ...harness.mount({ ...options, chart }), feed };
      window.searchApi = (window.chart.chart.modules as unknown as { symbolSearch: SearchApi }).symbolSearch;
    },
    { search, polish, options },
  );
  await nextFrame(page);
}

export const field = (page: Page) => page.getByRole('combobox');
export const list = (page: Page) => page.locator('[data-part=symbol-list]');
export const matches = (page: Page) => page.getByRole('option');
/** What a screen reader is told about the list. */
export const status = (page: Page) => page.locator('[data-part=symbol-search] > [role=status]');

/** The searches that were started, each with a "-" once nobody waits for its answer any more. */
export const asked = (page: Page) =>
  page.evaluate(() => window.asked.map(({ text, signal }) => text + (signal.aborted ? '-' : '')));

/** Answers the search with this number, from 0 on. */
export const answer = (page: Page, index: number, found: unknown) =>
  page.evaluate(({ index, found }) => window.asked[index]!.answer(found as []), { index, found });

export const symbol = (page: Page) => page.evaluate(() => window.chart.chart.state.symbol);

/** Waits until the newest search is one for this text. Returns its number. */
export async function searching(page: Page, text: string, before = 0): Promise<number> {
  await page.waitForFunction(({ text, before }) => window.asked.length > before && window.asked.at(-1)!.text === text, {
    text,
    before,
  });
  return page.evaluate(() => window.asked.length - 1);
}

/** Puts this into the focused field in one go, so that it is one search on a slow machine too. Returns its number. */
export async function ask(page: Page, text: string): Promise<number> {
  const before = await page.evaluate(() => window.asked.length);
  await page.keyboard.insertText(text);
  const wanted = await page.evaluate(() => (document.activeElement as HTMLInputElement).value.trim());
  return searching(page, wanted, before);
}

/** Puts this into the focused field and shows these matches. */
export async function find(page: Page, text: string, found: SymbolMatch[] = [AAPL, XETRA, MSFT]): Promise<void> {
  await answer(page, await ask(page, text), found);
  await matches(page).first().waitFor();
}
