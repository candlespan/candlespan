// The axis as an index: 100 stands where 0 % is. What it counts from is that of percent, so that is not tested again.
import { expect, test, type Page } from '@playwright/test';
import type { CompareApi } from '../../src/compare.ts';
import type { PriceScaleApi } from '../../src/scales.ts';
import { nextFrame, recordTexts } from './chart-setup.ts';
import { button, errors, labels, mount, rows } from './compare-setup.ts';

const INDEX = { labels: 'index' } as const;
const SPX = { options: { initial: [{ symbol: 'SPX' }] }, scale: INDEX };

/** Until it is drawn: after a dialog has opened, WebKit on a busy Linux machine can hold back the next frame for 8 s. */
async function choose(page: Page, labels: 'price' | 'percent' | 'index'): Promise<void> {
  await page.evaluate(
    (labels) => (window.chart.chart.modules as unknown as { priceScale: PriceScaleApi }).priceScale.use({ labels }),
    labels,
  );
  await nextFrame(page);
}
const lines = async (page: Page) =>
  (await page.locator('[data-part=legend-row]').allTextContents()).map((row) => row.replaceAll('\u00a0', ' '));

/** What is written right of the plot in the next frame. */
async function axis(page: Page): Promise<string[]> {
  await page.evaluate(() => {
    (window as unknown as { texts: unknown[] }).texts.length = 0;
    (window.chart.chart as unknown as { picture: { invalidate(): void } }).picture.invalidate();
  });
  await nextFrame(page);
  return page.evaluate(() => {
    const { texts } = window as unknown as { texts: { text: string; x: number }[] };
    const { width } = (window.chart.chart as unknown as { picture: { drawn: { layout: { width: number } } } }).picture
      .drawn.layout;
    return texts.filter(({ x }) => x > width).map(({ text }) => text);
  });
}

test('axis, tags and legend: a number that is no tick has the word', async ({ page }) => {
  await recordTexts(page);
  await mount(page, SPX);
  await expect.poll(() => rows(page)).toEqual(['SPX Index 106.00 53.00']);
  expect(await labels(page)).toBe('index');
  expect((await lines(page))[0]).toBe('Index: the close of May 26, 2026 = 100Index 121.00');
  const written = await axis(page);
  expect(written).toEqual(expect.arrayContaining(['100', 'Index 121.00', '121.00', 'Index 106.00']));
  expect(written.filter((text) => !/^(Index )?[\d.]+$/.test(text))).toEqual([]);
  await expect(page.locator('body > div')).toHaveScreenshot('index-100.png', { threshold: 0.05 });
  expect(await errors(page)).toEqual([]);
});

test('the symbol comes and goes: the index stays', async ({ page }) => {
  await mount(page, { scale: INDEX });
  expect(await labels(page)).toBe('index');
  await page.evaluate(() =>
    (window.chart.chart.modules as unknown as { compare: CompareApi }).compare.add({ symbol: 'SPX' }),
  );
  await expect.poll(() => rows(page)).toEqual(['SPX Index 106.00 53.00']);
  expect(await labels(page)).toBe('index');
  await page.evaluate(() => {
    const { compare } = window.chart.chart.modules as unknown as { compare: CompareApi };
    compare.remove(compare.active[0]!);
  });
  await expect.poll(() => rows(page)).toEqual([]);
  expect(await labels(page)).toBe('index');
});

test('the menu of a row says what comes', async ({ page }) => {
  await mount(page, SPX);
  const open = async () => {
    await page.getByRole('button', { name: 'Settings of SPX' }).focus();
    await page.keyboard.press('Enter');
  };
  const dialog = page.getByRole('dialog', { name: 'SPX' });
  await open();
  await expect(dialog.getByRole('button', { name: 'As an index with ACME' })).toHaveAttribute('aria-pressed', 'true');
  await choose(page, 'price');
  await expect(dialog.getByRole('button', { name: 'In percent with ACME' })).toHaveAttribute('aria-pressed', 'true');
  expect(await labels(page)).toBe('percent');
});

test.describe('at 390 px in Polish', () => {
  test.use({ viewport: { width: 390, height: 700 } });

  test('a tag takes about a quarter of the width', async ({ page }) => {
    await mount(page, { ...SPX, width: 390, polish: true });
    await expect.poll(() => rows(page)).toEqual(['SPX Indeks 106,00 53,00']);
    await expect(button(page, 'Skala cen: Indeks')).toBeVisible();
    const width = await page.evaluate(
      () =>
        (window.chart.chart as unknown as { picture: { drawn: { layout: { width: number } } } }).picture.drawn.layout
          .width,
    );
    expect(390 - width).toBeLessThanOrEqual(104);
    await expect(page.locator('body > div')).toHaveScreenshot('index-100-phone.png', { threshold: 0.05 });
  });
});
