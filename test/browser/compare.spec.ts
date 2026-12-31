// A trader compares symbols: the field above the chart, the line, its row and its tag.
import { expect, test, type Page } from '@playwright/test';
import type { CompareApi } from '../../src/compare.ts';
import { nextFrame, openList, recordTexts } from './chart-setup.ts';
import { active, add, button, errors, field, labels, mount, news, option, rows } from './compare-setup.ts';

const undone = (page: Page, text: string) => page.locator('[data-part=legend-row]', { hasText: text });

test('a symbol is added with the field: a line, a row and a tag in percent. The field is ready for the next one', async ({
  page,
}) => {
  await recordTexts(page);
  await mount(page);
  expect(await labels(page)).toBe('price');
  await add(page, 'sp');
  await expect(news(page)).toHaveText('SPX added');
  await expect.poll(() => rows(page)).toEqual(['SPX +6.00% 53.00']);
  expect(await labels(page)).toBe('percent');
  await page.evaluate(() => void ((window as unknown as { texts: object[] }).texts.length = 0));
  await page.evaluate(() => window.feed.price('SPX', '1D', 54));
  await expect.poll(() => rows(page)).toEqual(['SPX +8.00% 54.00']);
  await nextFrame(page);
  expect(
    await page.evaluate(() => (window as unknown as { texts: { text: string }[] }).texts.map(({ text }) => text)),
  ).toContain('+8.00%');
  await expect(field(page)).toBeFocused();
  await page.keyboard.type('nd');
  await option(page, /NDX/).waitFor();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect.poll(() => rows(page)).toEqual(['SPX +8.00% 54.00', 'NDX +30.00% 13.00']);
  expect(await page.evaluate(() => window.compared.map((symbols) => symbols.length))).toEqual([1, 2]);
  expect(await errors(page)).toEqual([]);
});

test('a symbol that is typed out is added with Enter, one after the other', async ({ page }) => {
  await mount(page);
  await button(page).click();
  for (const text of ['spx', 'ndx']) {
    await expect(field(page)).toBeFocused();
    await page.keyboard.type(text);
    await page.keyboard.press('Enter');
    await expect(field(page)).toHaveValue('');
  }
  await expect.poll(() => active(page)).toEqual(['SPX', 'NDX']);
});

test('the crosshair on another bar: percentage and price of that day', async ({ page }) => {
  await mount(page, { options: { initial: [{ symbol: 'SPX' }] } });
  await expect.poll(() => rows(page)).toEqual(['SPX +6.00% 53.00']);
  await page.locator('[aria-roledescription=chart]').focus();
  // The first press picks the last bar.
  await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('Shift+ArrowLeft');
  await expect.poll(() => rows(page)).toEqual(['SPX +4.00% 52.00']);
});

test('the open field lists what is compared, and a click takes it away: prices again', async ({ page }) => {
  await mount(page, { options: { initial: [{ symbol: 'SPX' }, { symbol: 'NDX' }] } });
  await button(page).click();
  await expect(page.getByRole('option')).toHaveText(['Remove SPX', 'Remove NDX']);
  await option(page, 'Remove SPX').click();
  await expect(undone(page, 'SPX removed')).toBeVisible();
  expect([await active(page), await labels(page)]).toEqual([['NDX'], 'percent']);
  await page.keyboard.press('Escape');
  await button(page).click();
  await option(page, 'Remove NDX').click();
  await expect.poll(() => labels(page)).toBe('price');
  expect([await active(page), await rows(page)]).toEqual([[], []]);
  // Both subscriptions have ended.
  expect(await page.evaluate(() => ['SPX', 'NDX'].map((symbol) => window.feed.live.get(symbol)!.length))).toEqual([
    0, 0,
  ]);
});

test('the button in the row removes it', async ({ page }) => {
  await mount(page, { options: { initial: [{ symbol: 'SPX' }] } });
  await expect.poll(() => rows(page)).toEqual(['SPX +6.00% 53.00']);
  await openList(page);
  await page.getByRole('button', { name: 'Remove SPX' }).focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => rows(page)).toEqual([]);
  expect([await active(page), await labels(page)]).toEqual([[], 'price']);
});

test('Escape gives the button and the focus back, a press on the chart only the button', async ({ page }) => {
  await mount(page);
  await button(page).click();
  await page.keyboard.type('sp');
  await page.keyboard.press('Escape');
  await expect(button(page)).toBeFocused();
  await expect(field(page)).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect(field(page)).toBeFocused();
  await page.mouse.click(300, 250);
  await expect(button(page)).toBeVisible();
  await expect(field(page)).toHaveCount(0);
  await expect(button(page)).not.toBeFocused();
});

test('the module leaves while its field is open: the chart has the focus', async ({ page }) => {
  await mount(page);
  await button(page).click();
  await expect(field(page)).toBeFocused();
  await page.evaluate(() => window.chart.chart.update({ modules: [] }));
  await expect(field(page)).toHaveCount(0);
  await expect(page.locator('[aria-roledescription=chart]')).toBeFocused();
  expect(await errors(page)).toEqual([]);
});

test('the same symbol again is there once, and it is said. At the limit the field says why nothing can be typed', async ({
  page,
}) => {
  await mount(page, { options: { max: 2 } });
  await add(page, 'sp');
  await expect(news(page)).toHaveText('SPX added');
  await page.keyboard.type('sp');
  await option(page, /Index SPX/).click();
  await expect(news(page)).toHaveText('SPX is there already');
  await page.keyboard.type('nd');
  await option(page, /Index NDX/).click();
  await expect(field(page, 'Add a symbol to compare, At most 2 symbols')).toBeFocused();
  await page.keyboard.type('x');
  await expect(page.getByRole('option')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await button(page).click();
  await option(page, 'Remove NDX').click();
  await expect(field(page)).toBeFocused();
  expect(await active(page)).toEqual(['SPX']);
});

test('one that cannot be loaded says why, the others stay, and it can be tried again', async ({ page }) => {
  await mount(page, { options: { initial: [{ symbol: 'SPX' }, { symbol: 'NONE' }] } });
  await expect.poll(() => rows(page)).toEqual(['NONE | Unknown symbol', 'SPX +6.00% 53.00']);
  await openList(page);
  await expect(page.getByRole('button', { name: 'Try again: NONE' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remove NONE' })).toHaveCount(1);
  expect([...new Set(await errors(page))]).toEqual([expect.stringContaining('NONE: ')]); // again with each try
});

for (const [polish, note, again] of [
  [false, 'Not from the data source of the chart', 'Try again: SPX'],
  [true, 'Z innego źródła danych niż wykres', 'Spróbuj ponownie: SPX'],
] as const) {
  test(`symbol and datafeed of the chart change together: no line, the row says why, and a button loads it from the new one${polish ? ', in Polish' : ''}`, async ({
    page,
  }) => {
    await recordTexts(page);
    await mount(page, { polish, options: { initial: [{ symbol: 'SPX' }] } });
    await expect.poll(async () => (await rows(page)).length).toBe(1);
    await page.evaluate(() => {
      const next = new window.harness.ManyFeed();
      next.has('OTHER', '1D', [10, 11, 12, 11, 12, 13]);
      next.has('SPX', '1D', [100, 102, 104, 106, 108, 110]); // another company
      window.chart.chart.update({ symbol: 'OTHER', datafeed: next });
    });
    await expect.poll(() => rows(page)).toEqual([`SPX | ${note}`]);
    // Its tag is gone from the axis.
    await page.evaluate(() => void ((window as unknown as { texts: object[] }).texts.length = 0));
    await page.evaluate(() => window.feed.price('SPX', '1D', 54));
    await nextFrame(page);
    expect(
      await page.evaluate(() =>
        (window as unknown as { texts: { text: string }[] }).texts
          .map(({ text }) => text)
          .filter((text) => /54|8[.,]00/.test(text)),
      ),
    ).toEqual([]);
    await openList(page);
    await page.getByRole('button', { name: again }).click();
    await expect.poll(() => rows(page)).toEqual([polish ? 'SPX +10,00% 110,00' : 'SPX +10.00% 110.00']);
    expect(await errors(page)).toEqual([expect.stringContaining('changed together')]);
  });
}

test('what was added is there again from what the chart has saved', async ({ page }) => {
  await mount(page);
  await add(page, 'sp');
  await expect.poll(() => rows(page)).toEqual(['SPX +6.00% 53.00']);
  await expect.poll(() => page.evaluate(() => JSON.stringify(window.save) ?? '')).toContain('SPX');
  const saved = await page.evaluate(() => window.save);
  await mount(page, { saved });
  await expect.poll(() => rows(page)).toEqual(['SPX +6.00% 53.00']);
  expect(await page.evaluate(() => window.compared)).toEqual([]); // no news for the page
});

test('in a pane of its own: the real price, and the main axis writes prices', async ({ page }) => {
  await mount(page, { options: { initial: [{ symbol: 'SPX' }] } });
  await expect.poll(() => rows(page)).toEqual(['SPX +6.00% 53.00']);
  await page.evaluate(() => {
    const { compare } = window.chart.chart.modules as unknown as { compare: CompareApi };
    compare.change(compare.active[0]!, { pane: 'own' });
  });
  await expect.poll(() => rows(page)).toEqual(['SPX 53.00']);
  expect(await labels(page)).toBe('price');
  expect(await page.evaluate(() => window.feed.log.filter((call) => call === 'SPX: bars latest'))).toHaveLength(1);
});

test('legend: false: no row, until something is wrong', async ({ page }) => {
  await mount(page, { options: { initial: [{ symbol: 'SPX' }], legend: false } });
  await expect.poll(() => labels(page)).toBe('percent');
  await nextFrame(page);
  await expect.poll(() => rows(page)).toEqual([]);
  await page.evaluate(() => window.feed.live.get('SPX')!.at(-1)!.onDisconnect());
  await expect.poll(() => rows(page)).toEqual(['SPX +6.00% 53.00 | Not live']);
});

test('without search there is no button, and the page can add and remove', async ({ page }) => {
  await mount(page, { options: { controls: false, initial: [{ symbol: 'SPX' }] } });
  await expect(button(page)).toHaveCount(0);
  await expect.poll(() => rows(page)).toEqual(['SPX +6.00% 53.00']);
  await expect(page.getByRole('button', { name: 'Remove SPX' })).toHaveCount(0);
});

for (const look of ['dark', 'light'] as const) {
  test(`the look, ${look}`, async ({ page }) => {
    await mount(page, { light: look === 'light', options: { initial: [{ symbol: 'SPX' }, { symbol: 'NDX' }] } });
    await expect.poll(() => rows(page)).toHaveLength(2);
    await button(page).click();
    await expect(page.getByRole('option')).toHaveCount(2);
    await expect(page.locator('body > div')).toHaveScreenshot(`compare-${look}.png`, { threshold: 0.05 });
  });
}

test('a narrow row: the field lies over it, and the chart does not jump', async ({ page }) => {
  await mount(page, { width: 390, polish: true, options: { initial: [{ symbol: 'SPX' }] } });
  await expect.poll(() => rows(page)).toEqual(['SPX +6,00% 53,00']);
  const height = () => page.locator('[data-part=top-row]').evaluate((row) => row.getBoundingClientRect().height);
  const before = await height();
  await button(page, 'Porównaj').click();
  const input = field(page, 'Dodaj instrument do porównania');
  await expect(input).toBeFocused();
  expect(await height()).toBe(before);
  expect((await input.boundingBox())!.width).toBeGreaterThan(360);
  await expect(page.locator('body > div')).toHaveScreenshot('compare-narrow-polish.png', { threshold: 0.05 });
  await page.keyboard.press('Escape');
  await expect(button(page, 'Porównaj')).toBeFocused();
  expect(await height()).toBe(before);
});
