// Compared symbols next to the price scale and the types. Each expected number is worked out here from the prices.
import { expect, test, type Page } from '@playwright/test';
import { MARKETS } from '../../examples/made-up-markets.ts';
import type { CompareApi } from '../../src/compare.ts';
import type { PriceScaleApi } from '../../src/scales.ts';
import { nextFrame, open, recordTexts } from './chart-setup.ts';
import { active, errors, labels, rows } from './compare-setup.ts';

type Modules = { compare: CompareApi; priceScale: PriceScaleApi };

declare global {
  interface Window {
    chosen: unknown[]; // every call of onChange of the price scale
    first: string | undefined; // what the axis had in the first frame with prices
  }
}

const NOW = Date.UTC(2026, 2, 13, 19, 30);
const percent = (price: number, base: number) => {
  const text = (Math.abs(price / base - 1) * 100).toFixed(2);
  return `${price < base ? '-' : '+'}${text}%`;
};
const since = (symbol: string, base: number) => {
  const { priceAt } = MARKETS.find((each) => each.symbol === symbol)!;
  return percent(priceAt(NOW), priceAt(base));
};
const written = (page: Page) =>
  page.evaluate(() => (window as unknown as { texts: { text: string }[] }).texts.map(({ text }) => text));
const notes = (page: Page) => page.locator('[data-part=legend-row]').allInnerTexts();

test('since one picked day: 5m, 1h and 1D have the same percentages, also over the change of the clocks', async ({
  page,
}) => {
  await recordTexts(page);
  await open(page);
  await page.evaluate(() => {
    const { harness } = window;
    window.chart = harness.mount({
      chart: {
        symbol: 'ACME',
        interval: '1D',
        datafeed: harness.markets.marketFeed(harness.markets.MARKETS),
        modules: [
          harness.compare({ initial: [{ symbol: 'SPX' }, { symbol: 'NDX' }, { symbol: 'BTC' }] }),
          harness.scales.priceScale({ initial: { labels: 'percent', since: '2026-03-06' } }),
        ],
      },
    });
  });
  // The exchange closed at 16:00 in New York, the day of BTC at midnight in UTC.
  const [close, midnight] = [Date.UTC(2026, 2, 5, 21), Date.UTC(2026, 2, 6)];
  for (const interval of ['1D', '1h', '5m'] as const) {
    await page.evaluate((interval) => {
      // It begins with 1D, and what is drawn already is not drawn again.
      if (interval !== '1D') {
        (window as unknown as { texts: object[] }).texts.length = 0;
      }
      window.chart.chart.update({ interval });
    }, interval);
    const [spx, ndx, btc] = [
      since('SPX', close),
      since('NDX', close),
      since('BTC', interval === '1D' ? midnight : close),
    ];
    await expect
      .poll(async () => (await rows(page)).map((row) => row.split(' ').slice(0, 2).join(' ')), {
        message: interval,
        timeout: 20_000,
      })
      .toEqual([`SPX ${spx}`, `NDX ${ndx}`, `BTC ${btc}`]);
    // The tags at the axis say the same.
    await expect
      .poll(() => written(page), interval)
      .toEqual(expect.arrayContaining([since('ACME', close), 'SPX', spx, 'NDX', ndx, 'BTC', btc]));
  }
  expect(await errors(page)).toEqual([]);
});

/** ACME and SPX with these closes, and a price scale before or after `compare`, or loaded later. */
async function mountScale(
  page: Page,
  spx: number[],
  { scale = {}, order = 'before' }: { scale?: object; order?: 'before' | 'after' | 'later' } = {},
): Promise<void> {
  await open(page);
  await page.evaluate(
    ({ spx, scale, order }) => {
      const { harness } = window;
      const feed = (window.feed = new harness.ManyFeed());
      feed.has('ACME', '1D', [100, 104, 108, 110, 115, 121]);
      feed.has('SPX', '1D', spx);
      Object.assign(window, { chosen: [], first: undefined });
      const prices = harness.scales.priceScale({ initial: scale, onChange: (choice) => window.chosen.push(choice) });
      const later = {
        title: 'Price scale',
        load: () => new Promise<typeof prices>((resolve) => setTimeout(resolve, 300, prices)),
      };
      const compared = harness.compare({ initial: [{ symbol: 'SPX' }] });
      const probe = {
        name: 'probe',
        attach: ({ main }: Parameters<Extract<typeof compared, { attach: unknown }>['attach']>[0]) =>
          void main.addLayer({ draw: () => void (window.first ??= window.chart?.chart.state.priceLabels) }),
      };
      window.chart = harness.mount({
        height: 400,
        chart: {
          symbol: 'ACME',
          datafeed: feed,
          modules: [
            ...(order === 'before' ? [prices] : []),
            compared,
            ...(order === 'after' ? [prices] : order === 'later' ? [later] : []),
            probe,
          ],
        },
      });
    },
    { spx, scale, order },
  );
  await expect.poll(() => rows(page)).toEqual([expect.stringContaining('SPX')]);
  await nextFrame(page);
}
const modules = (page: Page, run: (modules: Modules) => unknown) =>
  page.evaluate(`(${run})(window.chart.chart.modules)`);

for (const order of ['before', 'after', 'later'] as const) {
  test(`prices are chosen, and a symbol is compared, the scale ${order}: percent as long as it is there, and nobody has chosen that`, async ({
    page,
  }) => {
    await mountScale(page, [50, 51, 52, 55, 52, 53], { order });
    if (order === 'later') {
      await expect(page.getByRole('button', { name: 'Price scale: Percent' })).toBeVisible();
    }
    expect([await labels(page), await modules(page, ({ priceScale }) => priceScale.now.labels)]).toEqual([
      'percent',
      'price',
    ]);
    await modules(page, ({ compare }) => compare.remove(compare.active[0]!));
    await expect.poll(() => labels(page)).toBe('price');
    expect(await page.evaluate(() => window.chosen)).toEqual([]);
    expect([await active(page), await errors(page)]).toEqual([[], []]);
  });
}

test('a compared price below zero on a logarithm: linear, and the legend names the symbol', async ({ page }) => {
  await mountScale(page, [50, 51, 52, 55, -36.98, 53], { scale: { scale: 'logarithmic' } });
  await expect
    .poll(() => notes(page))
    .toEqual([expect.stringMatching(/^Linear: SPX has a price near or below 0/), expect.stringMatching(/^SPX/)]);
  expect((await rows(page))[0]).toContain('SPX +6.00% 53.00');
  expect(await page.evaluate(() => window.chart.chart.state.scale)).toBe('linear');
});

test('a base below zero gives no percentage, and no number that is none', async ({ page }) => {
  await recordTexts(page);
  await mountScale(page, [-36.98, 51, 52, 55, 52, 53]);
  expect(await rows(page)).toEqual(['SPX No percentage 53.00']);
  expect([...(await written(page)), ...(await notes(page))].filter((text) => /NaN|Infinity|∞/.test(text))).toEqual([]);
});

test('compare() without a symbol, candles and a linear scale are the same to the pixel as no modules', async ({
  page,
}) => {
  await open(page);
  const same = await page.evaluate(async () => {
    const { harness } = window;
    const pictures = [];
    for (const with_ of [false, true]) {
      const { candles, chartType } = harness.chartTypes;
      const modules = [
        harness.compare({ controls: false }),
        chartType({ available: [candles], controls: false }),
        harness.scales.priceScale({ controls: false }),
      ];
      const { chart, canvas, box } = harness.mount({ chart: { modules: with_ ? modules : [] } });
      while (chart.state.status !== 'ready') {
        await new Promise(requestAnimationFrame);
      }
      for (let i = 0; i < 3; i++) {
        await new Promise(requestAnimationFrame);
      }
      pictures.push(canvas('base').toDataURL() + canvas('overlay').toDataURL());
      chart.destroy();
      box.remove();
    }
    return pictures[0] === pictures[1];
  });
  expect(same).toBe(true);
});
