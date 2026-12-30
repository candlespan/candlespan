// What closes the list "Several things here", and what is left after it.
import { expect, test, type Page } from '@playwright/test';
import { nextFrame } from './chart-setup.ts';
import { chartHasFocus, heardInList, items, list, mountBoth, placeOfList } from './hit-list-setup.ts';
import { heightOf } from './hits-setup.ts';
import { at } from './input-setup.ts';

declare global {
  interface Window {
    pageHeard: string[]; // keys that reach the page
    windowListeners: number; // listeners on the window that are at work
  }
}

/** The list between both is open, in a page that listens to every key. */
async function openBoth(page: Page): Promise<number> {
  await page.addInitScript(() => {
    window.windowListeners = 0;
    const [add, remove] = [window.addEventListener, window.removeEventListener];
    window.addEventListener = (...args: Parameters<typeof add>) => (window.windowListeners++, add.apply(window, args));
    window.removeEventListener = (...args: Parameters<typeof remove>) => (
      window.windowListeners--,
      remove.apply(window, args)
    );
  });
  const y = await mountBoth(page);
  await page.evaluate(() => {
    window.pageHeard = [];
    document.addEventListener('keydown', ({ key }) => window.pageHeard.push(key));
    window.windowListeners = 0;
  });
  await page.mouse.click(...(await at(page, 300, y)));
  await expect(items(page).first()).toBeFocused();
  expect(await page.evaluate(() => window.windowListeners)).toBeGreaterThan(0);
  return y;
}

const ENDS: Record<string, (page: Page, y: number) => Promise<unknown>> = {
  Escape: (page) => page.keyboard.press('Escape'),
  'a press beside it': async (page, y) => page.mouse.click(...(await at(page, 100, y + 60))),
  'another symbol': (page) => page.evaluate(() => window.chart.chart.update({ symbol: 'MSFT' })),
  'another interval': (page) => page.evaluate(() => window.chart.chart.update({ interval: '1h' })),
  'input: false': (page) => page.evaluate(() => window.chart.chart.update({ input: false })),
  'the modules leave': (page) => page.evaluate(() => window.chart.chart.update({ modules: [] })),
};

for (const [name, end] of Object.entries(ENDS)) {
  test(`${name}: closed, the chart has the focus, and nothing was pressed`, async ({ page }) => {
    const y = await openBoth(page);
    await end(page, y);
    await expect(list(page)).toHaveCount(0);
    expect([await chartHasFocus(page), await heardInList(page)]).toEqual([true, []]);
    expect(await page.evaluate(() => [window.windowListeners, window.pageHeard])).toEqual([0, []]);
    // Neither the box around it.
    expect(await page.locator('[data-part=elements]').count()).toBe(0);
  });
}

test('Tab closes it and goes on from the chart', async ({ page, browserName }) => {
  await openBoth(page);
  await page.evaluate(() => document.body.append(document.createElement('input')));
  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
  await expect(list(page)).toHaveCount(0);
  await expect(page.locator('body > input')).toBeFocused();
});

test('destroy: nothing is left', async ({ page }) => {
  await openBoth(page);
  await page.evaluate(() => window.chart.chart.destroy());
  expect(await list(page).count()).toBe(0);
  expect(await page.evaluate(() => window.windowListeners)).toBeLessThanOrEqual(0);
  expect(await heardInList(page)).toEqual([]);
});

test('a press on a field of the page leaves the focus there', async ({ page }) => {
  await openBoth(page);
  await page.evaluate(() => document.body.append(document.createElement('input')));
  await page.locator('body > input').click();
  await expect(list(page)).toHaveCount(0);
  await expect(page.locator('body > input')).toBeFocused();
});

test('a second press between both while it is open: one list', async ({ page }) => {
  const y = await openBoth(page);
  await page.mouse.click(...(await at(page, 100, y)));
  await nextFrame(page);
  await expect(items(page)).toHaveCount(2);
  await expect(items(page).first()).toBeFocused();
  expect((await placeOfList(page)).left).toBe(112);
});

test('a press beside it on a line selects that line', async ({ page }) => {
  await openBoth(page);
  await page.evaluate(() => (window.things.line[0]!.value = 103));
  await page.evaluate(() => window.picks[0]!.at.chart!.redraw());
  await nextFrame(page);
  await page.mouse.click(...(await at(page, 100, Math.round(await heightOf(page, 103)))));
  await expect(list(page)).toHaveCount(0);
  expect(await heardInList(page)).toEqual(['press line']);
});
