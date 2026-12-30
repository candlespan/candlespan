// The place right of the last bar, where a line can end: its dates on the time axis and at the crosshair.
import { expect, test, type Page } from '@playwright/test';
import { nextFrame, recordTexts } from './chart-setup.ts';
import { button, mountDrawings } from './drawings-setup.ts';
import { at, drag, move } from './input-setup.ts';
import { errors } from './modules-setup.ts';

type Texts = Window & { texts: { text: string; x: number; y: number }[] };

/** What the next frames write, from left to right. */
async function written(page: Page, act: () => Promise<void>): Promise<string[]> {
  await page.evaluate(() => void ((window as unknown as Texts).texts.length = 0));
  await act();
  await nextFrame(page);
  return page.evaluate(() => [...(window as unknown as Texts).texts].sort((a, b) => a.x - b.x).map(({ text }) => text));
}

const guessed = (texts: string[]) => texts.filter((text) => text.startsWith('≈ '));

test('dates go on right of the last bar, the crosshair has them, and a line can end there', async ({ page }) => {
  await recordTexts(page);
  await mountDrawings(page);
  const axis = await written(page, () => drag(page, [600, 400], [300, 400]));
  expect(guessed(axis).length).toBeGreaterThan(1);

  const legend = page.locator('[data-part=legend]').first();
  expect(guessed(await written(page, () => move(page, 650, 200))).some((text) => /\w{3} \d/.test(text))).toBe(true);
  // Its prices are those of the last bar.
  await expect(legend).toContainText('Latest');

  await button(page).click();
  await page.mouse.click(...(await at(page, 200, 300)));
  await page.mouse.click(...(await at(page, 650, 200)));
  const ends = await page.evaluate(() => {
    const { chart } = window.chart;
    const { drawings } = chart.modules as unknown as { drawings: import('../../src/drawings.ts').DrawingsApi };
    return drawings.now.drawings.map(({ drawing }) => drawing.points.map(({ time }) => time));
  });
  expect(ends).toHaveLength(1);
  expect(ends[0]![1]).toBeGreaterThan(ends[0]![0]!);
  expect(await errors(page)).toEqual([]);
});

test('without drawings the axis and the crosshair end at the last bar', async ({ page }) => {
  await recordTexts(page);
  await mountDrawings(page);
  await page.evaluate(() => window.chart.chart.update({ modules: [] }));
  const texts = await written(page, async () => {
    await drag(page, [600, 400], [300, 400]);
    await move(page, 650, 200);
  });
  expect(guessed(texts)).toEqual([]);
});
