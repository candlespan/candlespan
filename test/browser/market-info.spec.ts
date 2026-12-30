import { expect, test } from '@playwright/test';
import { nextFrame } from './chart-setup.ts';
import { api, infoButton, line, mountMarket, panel, pass, SHARE } from './market-info-setup.ts';

test.use({ timezoneId: 'Europe/Warsaw' });

const MINUTES = 60_000;
const NEW_YORK = { chart: { interval: '1h' }, info: { timezone: 'America/New_York' }, step: 60 * MINUTES } as const;
const BEFORE = '2026-12-23T14:28Z';
const OPEN = '2026-12-23T18:58Z';
const HOLIDAY = '2026-12-25T15:00Z';

test('the line stands on the chart until the market opens, and a screen reader hears that', async ({ page }) => {
  const { status: _, ...answer } = SHARE;
  await mountMarket(page, { time: BEFORE, answer, mount: NEW_YORK });
  const shown = line(page).locator('div').first();
  await expect(shown).toHaveText('≈ Pre-market · opens 15:30 your time');
  await page.evaluate(() => window.market.tell({ status: null }));
  await expect(shown).toHaveText('Pre-market · opens 15:30 your time');
  await pass(page, 2 * MINUTES);
  await expect(shown).toBeHidden();
  await expect(page.locator('[data-part=market-spoken]')).toHaveText('Market open');
  await page.evaluate(() => window.market.tell({ status: { state: 'halted', reason: 'News pending' } }));
  await expect(shown).toHaveText('Trading halted · News pending');
  await expect(page.locator('[data-part=market-spoken]')).toHaveText('Trading halted · News pending');
});

test('"Info" opens the panel beside the chart, and Escape closes it and gives the focus back', async ({ page }) => {
  await mountMarket(page, { time: OPEN, mount: NEW_YORK });
  const width = () =>
    page.locator('[aria-roledescription=chart]').evaluate((chart) => chart.getBoundingClientRect().width);
  const before = await width();
  await infoButton(page).click();
  await expect(infoButton(page)).toHaveAttribute('aria-expanded', 'true');
  await expect(panel(page).getByRole('heading', { name: 'AAPL' })).toBeFocused();
  expect(await width()).toBeLessThan(before - 250);
  await expect(panel(page)).toContainText('Market open');
  await expect(panel(page)).toContainText('closes 16:00');
  await expect(panel(page)).toContainText('in 2 hr 2 min · 22:00 your time');
  await expect(panel(page).getByRole('row')).toContainText([
    'Today',
    'Pre-market04:00 – 09:30',
    'Main session09:30 – 16:00',
  ]);
  await expect(panel(page).locator('[aria-current=time]')).toHaveText('Main session09:30 – 16:00');
  await expect(panel(page).getByRole('link', { name: 'PDF' })).toHaveAttribute('rel', 'noopener noreferrer');
  await page.keyboard.press('Escape');
  await expect(panel(page)).toHaveCount(0);
  await expect(infoButton(page)).toBeFocused();
});

test('a failed answer: Retry asks again and keeps the focus in the panel, and what was there stays', async ({
  page,
}) => {
  await mountMarket(page, { time: OPEN, answer: null, mount: NEW_YORK, pinned: 'You can lose more than you pay in.' });
  await api(page, (market) => market.open());
  await expect(panel(page)).toContainText('Market info could not be loaded');
  await expect(panel(page)).toContainText('You can lose more than you pay in.');
  await page.evaluate((answer) => void (window.market.answer = answer), SHARE);
  await panel(page).getByRole('button', { name: 'Retry' }).click();
  await expect(panel(page)).toContainText('Acme Corporation');
  await expect(panel(page).getByRole('heading', { name: 'AAPL' })).toBeFocused();
  await page.evaluate(() => void (window.market.answer = null));
  await api(page, (market) => market.reload());
  await expect(panel(page)).toContainText('From 13:58, could not be loaded again');
  await expect(panel(page)).toContainText('Acme Corporation');
  await expect(line(page).locator('div').first()).toHaveText('Market state not certain');
});

test('a link goes to the page that wants it, and another source clears everything first', async ({ page }) => {
  await mountMarket(page, { time: OPEN, takesLinks: true, mount: { info: { ...NEW_YORK.info, currency: 'USD' } } });
  await api(page, (market) => market.open());
  await expect(panel(page)).toContainText('Price currencyUSD');
  await panel(page).getByRole('button', { name: 'PDF' }).click();
  expect(await page.evaluate(() => window.market.pressed)).toEqual([['https://example.com/kid.pdf', 'AAPL']]);
  const after = await api(page, (market) => {
    market.update({ source: { info: () => new Promise(() => {}) } });
    return market.now.info;
  });
  expect(after).toBeNull();
  await expect(panel(page)).not.toContainText('Margin');
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 700 } });
  test('the panel stands below the chart, which stays in the picture', async ({ page }) => {
    await mountMarket(page, { time: HOLIDAY, mount: { width: 390, height: 640, ...NEW_YORK } });
    await infoButton(page).click();
    const [chart, box] = [
      await page.locator('[aria-roledescription=chart]').boundingBox(),
      await panel(page).boundingBox(),
    ];
    expect(chart!.height).toBeGreaterThan(180);
    expect(box!.y).toBeGreaterThanOrEqual(chart!.y + chart!.height);
    await expect(line(page).locator('div').first()).toHaveText(
      'Market closed · Christmas · Pre-market from Mon 10:00 your time',
    );
  });
});

test('how the line and the panel look', async ({ page }) => {
  await page.setViewportSize({ width: 816, height: 656 });
  await mountMarket(page, { time: HOLIDAY, mount: { height: 640, ...NEW_YORK } });
  // On a Mac the room for a scrollbar depends on whether a mouse is connected.
  await page.addStyleTag({ content: '[data-part=side] { scrollbar-width: none }' });
  await api(page, (market) => market.open());
  await expect(panel(page)).toContainText('Acme Corporation');
  await page.mouse.move(5, 5);
  await nextFrame(page);
  await expect(page).toHaveScreenshot('market-info.png');
});
