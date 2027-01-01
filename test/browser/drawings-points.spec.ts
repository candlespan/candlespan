// Tools with several points: how these are called in the notices, in the settings and in the list.
import { expect, test, type Page } from '@playwright/test';
import { fromMenu, lines, mountDrawings } from './drawings-setup.ts';
import { at, drag } from './input-setup.ts';
import { errors } from './modules-setup.ts';

const click = async (page: Page, x: number, y: number) => page.mouse.click(...(await at(page, x, y)));
const chart = (page: Page) => page.locator('[aria-roledescription=chart]');
const form = (page: Page) => page.locator('[data-part=drawing-form]');

const pick = async (page: Page, name: string) => {
  await page.getByRole('button', { name: /^Draw(:|$)/ }).click();
  await page.getByRole('menuitemradio', { name, exact: true }).click();
};

/** How many prices and times the list shows of the only drawing. */
async function inList(page: Page) {
  await page.getByRole('button', { name: 'List of drawings' }).click();
  const picker = page.locator('[data-part=drawing-list]').getByRole('listitem').getByRole('button').first();
  const [prices, times] = await picker.evaluate((element) =>
    [...element.querySelectorAll('span > span')].slice(1, 3).map((line) => line.textContent.split(' – ').length),
  );
  await page.keyboard.press('Escape');
  return { prices, times };
}

test('a position: each click is announced, and its points have names and one right edge', async ({ page }) => {
  await mountDrawings(page, {}, true);
  await pick(page, 'Long position');
  await expect(chart(page)).toContainText('Next: Entry');
  await click(page, 300, 250);
  await expect(chart(page)).toContainText('Next: Target');
  await click(page, 450, 120);
  await expect(chart(page)).toContainText('Next: Stop');
  await click(page, 380, 320);
  await expect(chart(page)).not.toContainText('Next:');
  const [{ ends } = { ends: [] }] = await lines(page);
  expect(ends[2]![0]).toBe(ends[1]![0]);

  await fromMenu(page, 'Settings');
  // The stop ends where the target does, so nobody is asked for its date.
  const parts = await form(page)
    .getByRole('group')
    .evaluateAll((groups) => groups.map((group) => [group.ariaLabel, group.querySelectorAll('label').length]));
  expect(parts).toEqual([
    ['Entry', 2],
    ['Target', 2],
    ['Stop', 1],
  ]);
  await page.keyboard.press('Escape');

  expect(await inList(page)).toEqual({ prices: 3, times: 2 });

  // Sooner it would be the second click of a double click.
  await page.waitForTimeout(600);
  await drag(page, ends[2] as [number, number], [520, 340]);
  const [moved] = await lines(page);
  expect(moved!.ends[1]![0]).toBe(moved!.ends[2]![0]);
  expect(moved!.ends[1]![0]).toBeGreaterThan(ends[1]![0]! + 40);
  expect(await errors(page)).toEqual([]);
});

test('of a pattern with seven points the list shows where it begins and where it ends', async ({ page }) => {
  await mountDrawings(page, {}, true);
  await pick(page, 'Head and shoulders');
  for (const [x, y] of [
    [150, 300],
    [200, 200],
    [250, 280],
    [320, 120],
    [390, 280],
    [440, 200],
    [500, 320],
  ] as const) {
    await click(page, x, y);
  }
  expect((await lines(page))[0]!.ends).toHaveLength(7);
  expect(await inList(page)).toEqual({ prices: 2, times: 2 });
  await fromMenu(page, 'Settings');
  await expect(form(page).getByRole('group', { name: 'Point 7' })).toHaveCount(1);
  expect(await errors(page)).toEqual([]);
});
