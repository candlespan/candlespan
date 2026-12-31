// The indicators of a broker in the list of the trader.
import { expect, test, type Page } from '@playwright/test';
import type { IndicatorsApi } from '../../src/indicators.ts';
import { nextFrame, open } from './chart-setup.ts';
import { item, menuButton, mountIndicators, names, setLook } from './indicators-setup.ts';
import { errors } from './modules-setup.ts';

const ICON = 'M4 17l5-6 4 3 7-9';

/** A chart with two of ours and two of a broker, in window.chart. */
async function mountOwn(page: Page, options: object = {}, polish = false): Promise<void> {
  await open(page);
  await page.evaluate(
    ({ options, polish, ICON }) => {
      const { mount, indicators, defineIndicator, language, pl, sma, ema } = window.harness;
      const own = { ...sma, group: 'Acme signals' };
      const trend = defineIndicator({
        ...own,
        id: 'acme/trend',
        name: 'Trend strength',
        description: 'How sure a trend is',
        keywords: ['imbalance'],
        icon: ICON,
      });
      const flow = defineIndicator({ ...own, id: 'acme/flow', name: 'Order flow', description: undefined });
      const texts = {
        ...pl.texts,
        'Acme signals': 'Sygnały Acme',
        'Trend strength': 'Siła trendu',
        imbalance: 'nierównowaga',
      };
      const modules = [
        language(polish ? { ...pl, texts } : {}),
        indicators({ available: [sma, ema, trend, flow], ...options }),
      ];
      window.chart = mount({ chart: { modules } });
      window.api = (window.chart.chart.modules as unknown as { indicators: IndicatorsApi }).indicators;
    },
    { options, polish, ICON },
  );
  await nextFrame(page);
}

const menu = (page: Page) => page.getByRole('menu');

test('stand under a heading of their own, also in a short menu, with their icon', async ({ page }) => {
  await mountOwn(page);
  await menuButton(page).click();
  await expect(menu(page)).toMatchAriaSnapshot(`
    - menu "Indicators":
      - /children: equal
      - group "Averages":
        - text: Averages
        - menuitem "SMA Simple moving average"
        - menuitem "EMA Exponential moving average"
      - separator
      - group "Acme signals":
        - text: Acme signals
        - menuitem "Trend strength How sure a trend is"
        - menuitem "Order flow"
  `);
  expect(await item(page, 'Trend strength').locator('path').getAttribute('d')).toBe(ICON);
  await item(page, 'Order flow').click();
  expect(await names(page)).toEqual(['Order flow 20']);
  expect(await errors(page)).toEqual([]);
});

/** So many that the list has the field to search. */
const offerMany = (page: Page) =>
  page.evaluate(() => {
    const { defineIndicator, sma } = window.harness;
    const more = Array.from({ length: 9 }, (_, i) => defineIndicator({ ...sma, id: `more-${i}`, name: `More ${i}` }));
    window.api.update({
      available: [
        ...more,
        defineIndicator({ ...sma, id: 'acme/trend', name: 'Trend strength', keywords: ['imbalance'] }),
        sma,
      ],
    });
  });

test('the search finds one by its keywords, in the language of the chart and in English', async ({ page }) => {
  await mountOwn(page, {}, true);
  await offerMany(page);
  await menuButton(page).click();
  for (const word of ['nierownowaga', 'imbalance', 'strength', 'sila']) {
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type(word);
    await expect(page.getByRole('menuitem'), word).toHaveText([/^Siła trendu/]);
  }
  await page.keyboard.press('Enter');
  expect(await names(page)).toEqual(['Siła trendu 20']);
});

test('another language while the list is open: the field to search and what it says take it too', async ({ page }) => {
  await mountIndicators(page, [], { polish: true });
  await offerMany(page);
  await menuButton(page).click();
  const input = page.getByRole('textbox');
  await expect(input).toHaveAccessibleName('Szukaj wskaźnika');
  await page.keyboard.type('zzz');
  await expect(page.getByText('Nie znaleziono wskaźnika')).toBeVisible();
  await setLook(page, {});
  await expect(input).toHaveAccessibleName('Search indicators');
  await expect(page.getByText('No indicators found')).toBeVisible();
  await input.clear();
  await expect(page.getByText('Search indicators', { exact: true })).toBeVisible();
  // A short list has no field, and this one keeps its own until it closes.
  await page.evaluate(() => window.api.update({ available: [window.harness.sma] }));
  await page.keyboard.type('zzz');
  await expect(page.getByText('No indicators found')).toBeVisible();
});

/** The same chart, with a list of the ids that the page heard of. */
const mountDenied = async (page: Page, hears = true) => {
  await mountOwn(page, { initial: [{ id: 'acme/trend' }] });
  await page.evaluate((hears) => {
    window.saved = [];
    window.api.update({
      denied: { 'acme/trend': 'Not for your account' },
      onDenied: hears ? (id) => void window.saved.push(id) : undefined,
    });
  }, hears);
};

test('one that is denied stands there with a lock and the reason, and a press tells the page and adds nothing', async ({
  page,
}) => {
  await mountDenied(page);
  expect(await names(page)).toEqual(['Trend strength']);
  await expect(page.locator('[data-part=legend-row]')).toContainText('Not for your account');
  await menuButton(page).click();
  const locked = item(page, 'Trend strength');
  await expect(locked).toHaveAccessibleName('Trend strength How sure a trend is Not for your account');
  await expect(locked.locator('svg')).toHaveCount(2);
  await locked.click();
  await expect(menu(page)).toBeHidden();
  await expect(menuButton(page)).toBeFocused();
  await menuButton(page).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('t');
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => window.saved)).toEqual(['acme/trend', 'acme/trend']);
  expect(await names(page)).toEqual(['Trend strength']);
  expect(await errors(page)).toEqual([]);
});

test('a press on a denied one that nobody hears does nothing, and one that throws is reported', async ({ page }) => {
  await mountDenied(page, false);
  await menuButton(page).click();
  await expect(item(page, 'Trend strength')).toHaveAttribute('aria-disabled', 'true');
  await item(page, 'Trend strength').click({ force: true });
  await expect(menu(page)).toBeVisible();
  await page.evaluate(() =>
    window.api.update({
      onDenied: () => {
        throw new Error('no page');
      },
    }),
  );
  await item(page, 'Trend strength').click();
  expect(await errors(page)).toEqual([expect.stringContaining('"onDenied" threw: no page')]);
});
