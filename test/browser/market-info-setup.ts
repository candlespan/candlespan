import type { Page } from '@playwright/test';
import type { MarketInfo, MarketInfoApi, MarketInfoOptions } from '../../src/market-info.ts';
import type { AnyModule } from '../../src/module-types.ts';
import { HOURS } from '../helpers/market-days.ts';
import type { FakeClock } from '../helpers/fake-clock.ts';
import { ready } from './input-setup.ts';
import type { MountOptions } from './page.ts';

declare global {
  interface Window {
    market: {
      readonly clock: FakeClock;
      /** What the source says next. Null: it fails. */
      answer: MarketInfo | null;
      tell(changed: MarketInfo): void;
      readonly pressed: unknown[];
    };
  }
}

export const SHARE: MarketInfo = {
  description: 'Acme Corporation',
  exchange: 'Northgate Exchange',
  kind: 'Share',
  status: null,
  hours: HOURS.shares,
  groups: [
    {
      title: 'Your account',
      rows: [
        { label: 'Smallest order', value: 1, unit: 'share' },
        { label: 'Margin', value: 20, unit: '%' },
        { label: 'Overnight, long', value: -0.0114, unit: 'USD', detail: 'Per share. Three times on Wednesday' },
        { label: 'Next dividend', value: { day: '2027-02-12' } },
        { label: 'Key information document', value: 'PDF', link: 'https://example.com/kid.pdf' },
      ],
    },
  ],
};

type Options = Pick<MarketInfoOptions, 'controls' | 'notice' | 'without' | 'again'> & { pinned?: string };

/** A chart with facts about its market at a made-up time, which passes only in `pass`. `takesLinks`: the page opens them itself. */
export async function mountMarket(
  page: Page,
  {
    time,
    answer = SHARE,
    takesLinks = false,
    mount = {},
    ...options
  }: { time: string; answer?: MarketInfo | null; takesLinks?: boolean; mount?: MountOptions } & Options,
): Promise<void> {
  await ready(page, mount);
  await page.evaluate(
    ({ now, answer, takesLinks, options }) => {
      const { FakeClock, marketInfo } = window.harness;
      const clock = new FakeClock();
      clock.advance(now);
      const market: Window['market'] = (window.market = { clock, answer, tell() {}, pressed: [] });
      const source = {
        async info() {
          if (!market.answer) {
            throw new Error('503');
          }
          return market.answer;
        },
        watch(_symbol: string, tell: (changed: MarketInfo) => void) {
          market.tell = tell;
          return () => {};
        },
      };
      const onLink = takesLinks ? (...pressed: unknown[]) => void market.pressed.push(pressed) : undefined;
      window.chart.chart.update({ modules: [marketInfo({ source, clock, onLink, ...options }) as AnyModule] });
    },
    { now: Date.parse(time), answer, takesLinks, options },
  );
}

export const pass = (page: Page, milliseconds: number) =>
  page.evaluate((time) => window.market.clock.advance(time), milliseconds);
export const api = <Result>(page: Page, call: (market: MarketInfoApi) => Result) =>
  page.evaluate(`(${call})(window.chart.chart.modules.marketInfo)`) as Promise<Awaited<Result>>;
export const line = (page: Page) => page.locator('[data-part=market-line]');
export const panel = (page: Page) => page.getByRole('region', { name: 'Market info, AAPL' });
export const infoButton = (page: Page) => page.getByRole('button', { name: 'Market info' });
