// Layouts in real tabs of one browser, with the menu.
import { expect, test, type Page } from '@playwright/test';
import type { LayoutStore } from '../../src/layouts.ts';
import type { AnyModule } from '../../src/module-types.ts';
import { nextFrame, open } from './chart-setup.ts';

declare global {
  interface Window {
    layoutStore: LayoutStore;
  }
}

async function visit(page: Page, charts = ['main']): Promise<void> {
  await open(page);
  await page.evaluate((charts) => {
    const { harness } = window;
    window.layoutStore = harness.layoutStore({ here: harness.localLayouts('ann') });
    const link = harness.linked();
    window.charts = charts.map((name) => {
      const modules = [
        harness.volume(),
        harness.chartSettings(),
        harness.layouts({ store: window.layoutStore, chart: name }),
        link,
      ] as AnyModule[];
      const made = harness.mount({ width: 700, height: 420, chart: { ...window.layoutStore.last(name), modules } });
      // For each symbol and interval: without bars there are no rows in the legend.
      made.feed.getBars = ({ before }) =>
        Promise.resolve(before === undefined ? harness.generateBars(100, { step: 86_400_000 }) : []);
      return made;
    });
  }, charts);
  await expect(page.locator('[data-part=legend]')).toHaveText(charts.map(() => /\d/));
  await nextFrame(page);
}

const opener = (page: Page) => page.getByRole('button', { name: /^Layouts|^My layout|^Scalping|^Swing/ }).first();
/** Opens the list and picks. Sooner than after 550 ms it could be the second press of a double click. */
async function pick(page: Page, name: string): Promise<void> {
  await opener(page).click();
  await page.getByRole('menu').getByText(name, { exact: true }).click();
}
async function named(page: Page, action: string, name: string): Promise<void> {
  await pick(page, action);
  const field = page.getByRole('dialog').getByRole('textbox');
  await field.fill(name);
  await field.press('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
}
const setHeight = (page: Page, height: number) =>
  page.evaluate((height) => (window.charts[0]!.chart.modules as any).volume.set({ height }), height);
const height = (page: Page) => page.evaluate(() => (window.charts[0]!.chart.modules as any).volume.now.height);

test('new, rename, open, delete with "Undo": and all of it is there after a reload', async ({ page }) => {
  await visit(page);
  await expect(opener(page)).toHaveAccessibleName('Layouts');
  await setHeight(page, 0.4);
  await expect(opener(page)).toHaveAccessibleName('Layouts: My layout');
  await opener(page).click();
  const groups = page.getByRole('menu').getByRole('group');
  await expect(groups).toHaveText([
    /^LayoutsMy layout$/,
    /^New layout from this oneNew empty layout$/,
    /^This layoutRenameEarlier versionsAlways open with .+Delete$/,
    /^Saved /,
  ]);
  await expect(groups.nth(2)).toHaveAccessibleName('This layout');
  await page.keyboard.press('Escape');
  await named(page, 'New layout from this one', 'Scalping');
  await setHeight(page, 0.1);
  await page.evaluate(() => window.charts[0]!.chart.update({ symbol: 'ZETA', interval: '1h' }));

  await pick(page, 'My layout');
  expect(await height(page)).toBe(0.4);
  expect(
    await page.evaluate(() => [window.charts[0]!.chart.state.symbol, window.charts[0]!.chart.state.interval]),
  ).toEqual(['ZETA', '1D']);
  await named(page, 'Rename', 'Swing');
  await opener(page).click();
  await expect(page.getByRole('menuitemradio')).toHaveText(['Scalping', 'Swing']);
  await expect(page.getByRole('menu')).toContainText('only in this browser');
  await page.keyboard.press('Escape');

  await pick(page, 'Delete');
  await expect(page.locator('span', { hasText: 'Layout Swing deleted' })).toBeVisible();
  expect(await height(page)).toBe(0.1);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(opener(page)).toHaveAccessibleName('Layouts: Swing');
  expect(await height(page)).toBe(0.4);

  await visit(page);
  expect(await height(page)).toBe(0.4);
  expect(await page.evaluate(() => window.charts[0]!.chart.state.symbol)).toBe('ZETA');
});

test('somebody who has only looked at another symbol finds it again after a reload', async ({ page }) => {
  await visit(page);
  await page.evaluate(() => window.charts[0]!.chart.update({ symbol: 'ZETA', interval: '1h' }));
  await visit(page);
  const at = await page.evaluate(() => {
    const { symbol, interval } = window.charts[0]!.chart.state;
    return [symbol, interval, window.layoutStore.state.layouts.length];
  });
  expect(at).toEqual(['ZETA', '1h', 0]);
});

test('a name that is missing or taken is not stored, and "Back" leads out of the earlier versions', async ({
  page,
}) => {
  await visit(page);
  await setHeight(page, 0.4);
  await pick(page, 'New empty layout');
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(dialog).toContainText('A layout needs a name');
  await dialog.getByRole('textbox').fill('My layout');
  await dialog.getByRole('textbox').press('Enter');
  await expect(dialog).toContainText('There is a layout with this name');
  await page.keyboard.press('Escape');
  await pick(page, 'Earlier versions');
  await expect(page.getByRole('menu')).toContainText('There is none yet');
  await page.getByRole('menuitem', { name: 'Back' }).click();
  await expect(page.getByRole('menuitemradio')).toHaveCount(1);
});

test('earlier versions that come late do not open over another layout or a field', async ({ page }) => {
  await visit(page);
  await setHeight(page, 0.4);
  await named(page, 'New layout from this one', 'Scalping');
  await page.evaluate(() => {
    const { layoutStore } = window;
    const earlier = layoutStore.earlier.bind(layoutStore);
    layoutStore.earlier = (id) =>
      new Promise((resolve) => Object.assign(window, { answer: () => resolve(earlier(id)) }));
  });
  const answer = async () => {
    await page.evaluate(() => (window as unknown as { answer(): void }).answer());
    await nextFrame(page);
  };
  await pick(page, 'Earlier versions');
  await pick(page, 'My layout');
  await answer();
  await expect(page.getByRole('menu')).toHaveCount(0);

  await pick(page, 'Earlier versions');
  await pick(page, 'Rename');
  await answer();
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(page.getByRole('dialog').getByRole('textbox')).toBeFocused();
  await page.keyboard.press('Escape');

  await pick(page, 'Earlier versions');
  await answer();
  await expect(page.getByRole('menu')).toContainText('There is none yet');
});

test('two tabs: a new layout is in the list of the other one, and changes of both stay', async ({ page, context }) => {
  await visit(page);
  await setHeight(page, 0.4);
  const other = await context.newPage();
  await visit(other);
  expect(await height(other)).toBe(0.4);
  await setHeight(page, 0.2);
  await other.evaluate(() => (window.charts[0]!.chart.modules as any).chartSettings.set({ grid: false }));
  await named(other, 'New layout from this one', 'Scalping');
  await expect
    .poll(() => page.evaluate(() => window.layoutStore.state.layouts.map(({ name }) => name)))
    .toEqual([null, 'Scalping']);
  await visit(page);
  expect(await height(page)).toBe(0.2);
  expect(await page.evaluate(() => (window.charts[0]!.chart.modules as any).chartSettings.now.grid)).toBe(false);

  // What the other one changes in the same layout is there at once. One that it deletes stays on the screen until the next change stores it again.
  await other.evaluate(() =>
    window.layoutStore.open(window.layoutStore.state.layouts.find(({ name }) => name === null)!.id),
  );
  await setHeight(other, 0.3);
  await expect.poll(() => height(page)).toBe(0.3);
  await other.evaluate(() => window.layoutStore.remove(window.layoutStore.state.open!));
  await opener(page).click();
  await expect(page.getByRole('menu')).toContainText('Deleted on another device');
  await page.keyboard.press('Escape');
  await setHeight(page, 0.4);
  await expect(opener(page)).toHaveAccessibleName('Layouts: My layout');
});

test('two new tabs: the change of the second one goes into the first layout, which the other one has made', async ({
  page,
  context,
}) => {
  const other = await context.newPage();
  await visit(page);
  await visit(other);
  await setHeight(page, 0.4);
  const names = (tab: Page) => tab.evaluate(() => window.layoutStore.state.layouts.map(({ name }) => name));
  await expect.poll(() => names(other)).toEqual([null]);
  await setHeight(other, 0.2);
  await expect.poll(() => height(page)).toBe(0.2);
  for (const each of [page, other]) {
    expect(await names(each)).toEqual([null]);
    await expect(opener(each)).toHaveAccessibleName('Layouts: My layout');
  }
});

test('two linked charts: one symbol for both, and each one its own settings', async ({ page }) => {
  await visit(page, ['one', 'two']);
  await setHeight(page, 0.4);
  await page.evaluate(() => {
    window.layoutStore.create('Scalping', 'page');
    window.charts[1]!.chart.update({ symbol: 'ZETA', interval: '1h' });
    window.layoutStore.open(window.layoutStore.state.layouts.find(({ name }) => name === null)!.id);
  });
  const states = () =>
    page.evaluate(() => window.charts.map(({ chart: { state } }) => `${state.symbol} ${state.interval}`));
  expect(await states()).toEqual(['ZETA 1D', 'ZETA 1D']);
  expect(await height(page)).toBe(0.4);
  expect(await page.evaluate(() => (window.charts[1]!.chart.modules as any).volume.now.height)).not.toBe(0.4);
});

test('after a reload a chart that does not share its symbol has its own, and "Always open with" is for the others', async ({
  page,
}) => {
  await visit(page, ['one', 'two']);
  await page.evaluate(() => {
    const { chart } = window.charts[1]!;
    (chart.modules as any).linked.set({ symbol: false });
    chart.update({ symbol: 'ZETA' });
    window.layoutStore.setAlways(window.layoutStore.state.open!, 'GOLD');
  });
  // The second time shows what the first one has written down.
  for (let i = 0; i < 2; i++) {
    await visit(page, ['one', 'two']);
    expect(await page.evaluate(() => window.charts.map(({ chart }) => chart.state.symbol))).toEqual(['GOLD', 'ZETA']);
  }
});

test('a newer version of the page has stored the open layout: a change says that it is not saved, and the layout stays', async ({
  page,
  context,
}) => {
  await visit(page);
  await setHeight(page, 0.4);
  const other = await context.newPage();
  await open(other);
  const [key, text] = await other.evaluate(() => {
    const key = Object.keys(localStorage).find((key) => /layouts.row.(?!person)/.test(key))!;
    const text = JSON.stringify({ value: { version: 2, name: 'Next', charts: [] }, at: 1 });
    localStorage.setItem(key, text);
    return [key, text] as const;
  });
  const button = page.getByRole('button', { name: 'Layouts: Next' });
  await expect(button).toHaveAccessibleName('Layouts: Next');
  await setHeight(page, 0.2);
  await expect(button).toHaveAccessibleName('Layouts: Next. Not saved. Needs a newer version of this page');
  expect(await height(page)).toBe(0.2);
  await button.click();
  const menu = page.getByRole('menu');
  await expect(menu).toContainText('Not saved. Needs a newer version of this page');
  for (const name of ['Rename', 'Delete']) {
    await expect(menu.getByText(name, { exact: true })).toHaveCount(0);
  }
  await page.keyboard.press('Escape');
  expect(await other.evaluate((key) => localStorage.getItem(key), key)).toBe(text);
});

test('on a server: what one device changes arrives on the other, also what was changed without a connection', async ({
  page,
}) => {
  await page.goto('/examples/gallery/layouts-on-a-server/');
  const device = (i: number) => page.locator('#devices > div').nth(i);
  const add = async (i: number, indicator: RegExp) => {
    await device(i)
      .getByRole('button', { name: /^Indicators/ })
      .click();
    await device(i).getByRole('menuitem', { name: indicator }).click();
  };
  await expect(device(1).locator('[data-part=legend]')).toContainText(/\d/, { timeout: 15_000 });
  await add(0, /^RSI/);
  await expect(device(1)).toContainText('RSI 14', { timeout: 10_000 });

  await page.getByRole('checkbox', { name: 'Connected' }).uncheck();
  await add(1, /^SMA/);
  const sign = device(1).getByRole('button', { name: /Not saved. Trying again/ });
  await expect(sign).toBeVisible({ timeout: 10_000 });
  await page.getByRole('checkbox', { name: 'Connected' }).check();
  await expect(device(0)).toContainText('SMA 20', { timeout: 15_000 });
  await expect(device(0)).toContainText('RSI 14');
  await expect(sign).toHaveCount(0);
});
