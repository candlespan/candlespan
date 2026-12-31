// The volume profile as a trader has it: menu, legend and settings, with the indicators on the chart and without them.
import { expect, test, type Page } from '@playwright/test';
import { button, field, form, menuButton, names, openForm } from './indicators-setup.ts';
import { active, mountStudies } from './volume-studies-setup.ts';

const spoken = '[aria-live=polite]';

test('a trader finds it in the menu of the indicators, sets it in its row, and removes it with a way back', async ({
  page,
}) => {
  await mountStudies(page, { indicators: true, options: { initial: [] } });
  await expect(button(page, 'Volume profile')).toHaveCount(0);
  await menuButton(page).click();
  await page.getByRole('menuitem', { name: /^Volume profile/ }).click();
  await expect(page.locator(spoken).filter({ hasText: 'Volume profile added' })).toHaveCount(1);
  expect(await names(page)).toContain('Volume profile');
  // Its menu is that of another module, so its settings open over its own row.
  await openForm(page, 'Volume profile');
  const box = (await form(page).boundingBox())!;
  expect(box.x >= 0 && box.y >= 0 && box.width > 200).toBe(true);
  await field(page, 'Rows').fill('20');
  await field(page, 'Rows').press('Enter');
  await expect.poll(async () => (await active(page))[0]!.inputs).toMatchObject({ rows: 20 });
  await page.keyboard.press('Escape');
  await expect(form(page)).toHaveCount(0);
  await button(page, 'Remove Volume profile').focus();
  await page.keyboard.press('Enter');
  expect(await active(page)).toEqual([]);
  await button(page, 'Undo').click();
  expect(await active(page)).toMatchObject([{ id: 'visible', inputs: { rows: 20 } }]);
});

test('alone it has a button, whose menu and settings the keyboard reaches', async ({ page }) => {
  await mountStudies(page);
  await button(page, 'Volume profile').focus();
  await page.keyboard.press('Enter');
  await page.getByRole('menuitem', { name: /^Volume profile/ }).press('Enter');
  await expect.poll(async () => (await active(page)).length).toBe(2);
  await openForm(page, 'Volume profile');
  await page.keyboard.press('Escape');
  await expect(form(page)).toHaveCount(0);
  await expect(button(page, 'Settings of Volume profile').first()).toBeFocused();
});

/** A place in the plot, of the main pane. */
const inPlot = async (page: Page, x: number, y: number) => {
  const box = (await page.locator('[role=group]').boundingBox())!;
  return [box.x + x, box.y + y] as const;
};
const pickIn = async (page: Page, name: RegExp) => {
  await menuButton(page).click();
  await page.getByRole('menuitem', { name }).click();
};

test('an anchored VWAP: a click picks its first bar, Escape does not, and the keys do it too', async ({ page }) => {
  await mountStudies(page, { indicators: true, options: { initial: [] } });
  await pickIn(page, /^Anchored VWAP/);
  const row = page.locator('[data-part=legend-row]').filter({ hasText: 'Anchored VWAP' });
  await expect(row).toContainText('pick the first bar');
  await page.keyboard.press('Escape');
  await expect(row).toHaveCount(0);
  await pickIn(page, /^Anchored VWAP/);
  await page.mouse.move(...(await inPlot(page, 300, 250)));
  await expect.poll(() => page.evaluate(() => window.byPrice.now.picking)).toBe('anchoredVwap');
  await page.mouse.click(...(await inPlot(page, 300, 250)));
  await expect.poll(async () => (await active(page)).length).toBe(1);
  await expect(page.locator(spoken).filter({ hasText: 'Anchored VWAP added' })).toHaveCount(1);
  // The focus is in the chart, so the arrows are for the crosshair.
  await pickIn(page, /^Anchored VWAP/);
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator(spoken).filter({ hasText: /^\w{3} \d+.*, \d+\.\d\d$/ })).toHaveCount(1);
  await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await active(page)).length).toBe(2);
  const [first, second] = (await active(page)) as unknown as { from: number }[];
  expect(second!.from).toBeGreaterThan(first!.from);
});

test('a fixed range: one drag picks it, its line selects it, and an end can be moved', async ({ page }) => {
  await mountStudies(page, { indicators: true, options: { initial: [] } });
  await pickIn(page, /^Fixed range volume profile/);
  const drag = async (from: readonly [number, number], to: readonly [number, number]) => {
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move((from[0] + to[0]) / 2, from[1], { steps: 4 });
    await page.mouse.move(...to, { steps: 4 });
    await page.mouse.up();
  };
  await drag(await inPlot(page, 250, 250), await inPlot(page, 450, 250));
  const range = async () => ((await active(page)) as unknown as { from: number; to: number }[])[0];
  await expect.poll(async () => (await range()) !== undefined).toBe(true);
  const picked = (await range())!;
  expect(picked.to).toBeGreaterThan(picked.from);
  // The line lies above the highest price of the range, wherever that is.
  const [x, top] = await inPlot(page, 350, 0);
  const pointed = () => page.evaluate(([x, y]) => getComputedStyle(document.elementFromPoint(x!, y!)!).cursor, [x, y]);
  let y = top + 60;
  for (; y < top + 400; y += 3) {
    await page.mouse.move(x, y);
    if ((await pointed()) === 'pointer') {
      break;
    }
  }
  await page.mouse.click(x, y);
  const [end] = await inPlot(page, 450, 0);
  await drag([end, y], [end + 80, y]);
  await expect.poll(async () => (await range())!.to).toBeGreaterThan(picked.to);
  expect((await range())!.from).toBe(picked.from);
  await expect(
    page.locator('[data-part=legend-row]').filter({ hasText: 'Fixed range volume profile moved' }),
  ).toBeVisible();
  await button(page, 'Undo').click();
  expect(await range()).toMatchObject(picked);
  // With its row the button goes, and the chart has the focus again.
  await expect(button(page, 'Undo')).toHaveCount(0);
  await page.keyboard.press('Delete');
  await expect.poll(async () => (await active(page)).length).toBe(0);
  await button(page, 'Undo').click();
  await expect.poll(async () => (await active(page)).length).toBe(1);
});
