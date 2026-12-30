// A list that a trader has stored, with an entry that this page cannot show.
import { expect, test, type Page } from '@playwright/test';
import type { ActiveIndicator, Indicator } from '../../src/indicators.ts';
import { more, moreList, nextFrame, openList, overRow, pressAt } from './chart-setup.ts';
import { button, mountIndicators, names } from './indicators-setup.ts';

const GONE = { id: 'vwap', inputs: { session: ['day'] } } as unknown as ActiveIndicator;
const STORED = [{ id: 'sma' }, GONE, { id: 'rsi' }];

const ids = (page: Page) => page.evaluate(() => window.api.active.map(({ id }) => id));
const row = (page: Page) => page.locator('[data-part=legend-row]').filter({ hasText: 'vwap' });

/** Makes "vwap" available, which has a pane of its own here. */
const bring = (page: Page) =>
  page.evaluate(() => {
    const { sma, ema, rsi, macd } = window.harness;
    const { inputs, ...own } = rsi as Indicator;
    const vwap = {
      ...own,
      id: 'vwap',
      name: 'VWAP',
      inputs: { ...inputs, session: { type: 'color', label: 'Session', default: '#ffffff' } },
    };
    window.api.update({ available: [sma, ema, rsi, macd, vwap as Indicator] });
  });

for (const [language, words, remove, removed] of [
  ['English', 'not available here', 'Remove vwap', 'vwap removed'],
  ['Polish', 'niedostępne tutaj', 'Usuń vwap', 'Usunięto vwap'],
] as const) {
  test(`an entry that cannot be shown says so, and goes with its button, in ${language}`, async ({ page }) => {
    await mountIndicators(page, STORED, { polish: language === 'Polish' });
    await expect(row(page)).toContainText(`vwap${words}`);
    expect(await ids(page)).toEqual(['sma', 'vwap', 'rsi']);
    // Nothing that a trader has not done is an event of the list.
    expect(await page.evaluate(() => window.saved)).toEqual([]);
    await overRow(page, 'vwap');
    await pressAt(page, 10_000);
    await button(page, remove).click();
    expect(await names(page)).toEqual(['SMA 20', removed, 'RSI 14']);
    expect(await ids(page)).toEqual(['sma', 'rsi']);
  });
}

test.describe('touch', () => {
  test.use({ hasTouch: true });

  test('with a finger, in a narrow chart', async ({ page }) => {
    await mountIndicators(page, STORED, { width: 390 });
    await more(page).tap();
    await pressAt(page, 10_000);
    await button(page, 'Remove vwap').tap();
    expect(await names(page)).toEqual(['SMA 20', 'vwap removed', 'RSI 14']);
  });
});

test('it shows with legend: false, and nobody hears of it', async ({ page }) => {
  await mountIndicators(page, [], { options: { legend: false } });
  await page.evaluate((entry) => {
    const heard: (string | null)[] = [];
    Object.assign(window, { heard });
    for (const region of window.chart.box.querySelectorAll('[aria-live]')) {
      new MutationObserver(() => heard.push(region.textContent)).observe(region, {
        childList: true,
        characterData: true,
        subtree: true,
      });
    }
    window.chart.chart.open({ layout: { indicators: { active: [{ ...entry, key: 'v' }] } } });
  }, GONE);
  await expect(row(page)).toContainText('vwapnot available here');
  expect(await page.evaluate(() => (window as unknown as { heard: string[] }).heard)).toEqual([]);
});

for (const [why, go] of [
  ['a key takes the row away', (page: Page) => page.keyboard.press('Enter')],
  ['the indicator is shown now', bring],
] as const) {
  test(`the focus stays in the list of the legend when ${why}`, async ({ page }) => {
    await mountIndicators(page, STORED, { width: 200 });
    await openList(page);
    await button(page, 'Remove vwap').focus();
    await go(page);
    await nextFrame(page);
    await expect(button(page, 'Remove vwap')).toHaveCount(0);
    await expect(moreList(page)).toBeFocused();
  });
}

test('a button keeps the focus while an entry before it is shown', async ({ page }) => {
  await mountIndicators(page, STORED);
  await button(page, 'Remove RSI 14').focus();
  await bring(page);
  expect(await names(page)).toEqual(['SMA 20', expect.stringMatching(/^VWAP/), 'RSI 14']);
  await expect(button(page, 'Remove RSI 14')).toBeFocused();
});
