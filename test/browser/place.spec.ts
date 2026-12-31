// Controls of the chart in elements of the page.
import { expect, test, type Page } from '@playwright/test';
import { nextFrame, open } from './chart-setup.ts';
import { errors } from './modules-setup.ts';

type Update = { update(options: { place?: 'top' | 'end' | HTMLElement }): void };

/** A header and an aside of the page around a chart in window.chart, with everything that can be in them. */
async function mount(page: Page): Promise<void> {
  await open(page);
  await page.evaluate(() => {
    const { harness } = window;
    const { chartTypes, scales, sma, rsi } = harness;
    document.body.innerHTML = `
      <style>
        button { background: red !important; font: 30px serif }
        header { position: relative; z-index: 1; display: flex; gap: 8px; width: 900px }
        aside { position: relative; width: 300px }
      </style><header></header><aside></aside>`;
    const [header, aside] = document.querySelectorAll<HTMLElement>('header, aside');
    window.chart = harness.mount({
      width: 900,
      height: 400,
      bare: true,
      bars: 300,
      chart: {
        datafeed: harness.manySymbols(),
        timezone: 'Etc/UTC',
        modules: [
          harness.symbolSearch({ search: async () => [{ symbol: 'MSFT' }], place: header! }),
          harness.quote({ place: header! }),
          chartTypes.chartType({ available: [chartTypes.candles, chartTypes.line], place: header! }),
          scales.priceScale({ place: header! }),
          harness.indicators({ available: [sma, rsi], place: header! }),
          harness.customButton({ name: 'help', label: 'Help', onPress() {}, place: header! }),
          harness.customPanel({
            name: 'news',
            title: 'News',
            open: true,
            place: aside!,
            button: false,
            content: (element) => element.append('text'),
          }),
        ],
      },
    });
  });
  await expect(page.locator('[data-part=legend]')).toContainText(/\d/);
  await nextFrame(page);
}

const root = (page: Page) => page.locator('[aria-roledescription=chart]');
const type = (page: Page) => page.getByRole('button', { name: /^Chart type/ });
async function openTypes(page: Page) {
  await type(page).click();
  return page.getByRole('menu', { name: 'Chart type' });
}

test('they stand there in the order of the modules, with the colors of the chart, and the chart has no row', async ({
  page,
}) => {
  await mount(page);
  await expect(page.locator('[data-part=top-row], [data-part=dock], [data-part=side]')).toHaveCount(0);
  expect(await root(page).evaluate((root) => root.parentElement!.getBoundingClientRect().height)).toBe(400);
  const inside = page.locator('header');
  await expect(inside.getByRole('combobox')).toHaveValue('AAPL');
  expect(await inside.getByRole('button').evaluateAll((all) => all.map((each) => each.textContent))).toEqual([
    '',
    'Linear',
    'Indicators',
    'Help',
  ]);
  await expect(page.locator('aside').getByRole('region', { name: 'News' })).toContainText('text');
  const colorOf = () => inside.locator('[data-part=in-page]').evaluate((holder) => getComputedStyle(holder).color);
  const dark = await colorOf();
  await page.evaluate(() => {
    const { harness, chart } = window;
    chart.chart.update({
      modules: [
        harness.theme(harness.light),
        harness.customButton({ name: 'help', label: 'Help', onPress() {}, place: document.querySelector('header')! }),
      ],
    });
  });
  expect(await colorOf()).not.toBe(dark);
  await expect(inside.getByRole('button')).toHaveCount(1);
  await expect(page.locator('aside [data-part=in-page]')).toHaveCount(0);
  await page.evaluate(() => window.chart.chart.destroy());
  await expect(page.locator('[data-part=in-page]')).toHaveCount(0);
  expect(await errors(page)).toEqual([]);
});

test('a list opens below the header, and can be used', async ({ page }) => {
  await mount(page);
  const list = await openTypes(page);
  const header = (await page.locator('header').boundingBox())!;
  const box = (await list.boundingBox())!;
  expect(Math.abs(box.y - (header.y + header.height))).toBeLessThan(4);
  expect(Math.abs(box.x - (await type(page).boundingBox())!.x)).toBeLessThan(2);
  await list.getByRole('menuitemradio', { name: 'Line' }).click();
  await expect(type(page)).toHaveAccessibleName('Chart type: Line');

  await page.getByRole('combobox').click();
  await page.getByRole('combobox').fill('MS');
  const match = page.getByRole('option').first();
  await expect(match).toBeVisible();
  const field = (await page.getByRole('combobox').boundingBox())!;
  expect((await match.boundingBox())!.y).toBeGreaterThan(field.y + field.height);
  await match.click();
  await expect(page.getByRole('combobox')).toHaveValue('MSFT');
});

test('custom properties of the page move a list, so controls can also stand in a rail or at the bottom', async ({
  page,
}) => {
  await mount(page);
  await page.evaluate(() => {
    const { style } = document.querySelector('header')!;
    Object.assign(style, { flexDirection: 'column', width: '56px' });
    document.body.style.margin = '0';
    for (const [name, value] of Object.entries({ top: '8px', left: '64px', width: '300px' })) {
      style.setProperty(`--candlespan-popup-${name}`, value);
    }
  });
  // Only the icon is left.
  await expect(type(page)).toHaveText('');
  const list = await openTypes(page);
  const { x, y, width } = (await list.boundingBox())!;
  expect([x, y, width]).toEqual([64, 8, 190]);
});

test('`place` can change while the chart runs, and the focus is not lost', async ({ page }) => {
  await mount(page);
  await type(page).focus();
  await page.evaluate(() => {
    const { chartType, priceScale, indicators, symbolSearch, news } = window.chart.chart.modules as unknown as Record<
      string,
      Update
    >;
    for (const each of [chartType, priceScale, indicators]) {
      each!.update({ place: 'end' });
    }
    symbolSearch!.update({ place: undefined });
    news!.update({ place: undefined });
  });
  const row = page.locator('[data-part=top-row]');
  await expect(row.getByRole('combobox')).toBeVisible();
  await expect(row.getByRole('button')).toHaveCount(3);
  await expect(page.locator('[data-part=side]').getByRole('region', { name: 'News' })).toBeVisible();
  await expect(page.locator('header').getByRole('button')).toHaveCount(1);
  await expect(root(page)).toBeFocused();
  await page.evaluate(() => {
    const { indicators } = window.chart.chart.modules as unknown as Record<string, Update>;
    indicators!.update({ place: document.querySelector('header')! });
  });
  await expect(page.locator('header').getByRole('button')).toHaveCount(2);
  expect(await errors(page)).toEqual([]);
});
