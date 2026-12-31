// The sets that a trader saves in this browser: through our dialog, after a reload, in two tabs and on a shared computer.
import { expect, test, type Page } from '@playwright/test';
import { names } from './indicators-setup.ts';
import { dialog, inDialog, mount, openSets, press, type ApiWithSets } from './indicator-sets-setup.ts';

const field = (page: Page) => dialog(page).getByRole('textbox', { name: 'Name' });
const own = (page: Page) =>
  page.evaluate(() =>
    (window.api as ApiWithSets).sets.now.available
      .filter(({ fixed }) => !fixed)
      .map(({ name, active }) => `${name}: ${active.map(({ id }) => id).join()}`),
  );
const saveAs = async (page: Page, name: string) => {
  await press(page, 'Save current indicators');
  await field(page).fill(name);
  await page.keyboard.press('Enter');
};

test('Morning is saved with the keyboard, is there after a reload, and is renamed, updated and deleted', async ({
  page,
}) => {
  await mount(page, { user: 'ann' });
  await openSets(page);
  await inDialog(page, 'Save current indicators').focus();
  await page.keyboard.press('Enter');
  await expect(field(page)).toBeFocused();
  await expect(dialog(page).getByRole('list', { name: 'Indicators' })).toHaveText('MACD 12 26 9');
  await page.keyboard.type('Morning');
  await page.keyboard.press('Enter');
  await expect(inDialog(page, /^Morning/)).toBeFocused();
  await expect(dialog(page).getByRole('status')).toHaveText('Morning is saved');

  await mount(page, { user: 'ann' });
  await openSets(page);
  await press(page, /^Trend/);
  await expect.poll(() => names(page)).toContain('EMA 26');
  await openSets(page);
  await press(page, 'More for Morning');
  await press(page, 'Rename');
  await expect(field(page)).toHaveValue('Morning');
  await field(page).fill('Evening');
  await press(page, 'Save');
  await press(page, 'More for Evening');
  // What goes and what comes, before it does.
  await press(page, 'Update from chart');
  await expect(dialog(page).getByRole('list', { name: 'Goes' })).toHaveText('MACD 12 26 9');
  await expect(dialog(page).getByRole('list', { name: 'Comes' }).getByRole('listitem')).toHaveText([
    'EMA 12',
    'EMA 26',
    'RSI 14',
  ]);
  expect(await own(page)).toEqual(['Evening: macd']);
  await press(page, 'Update');
  await expect.poll(() => own(page)).toEqual(['Evening: ema,ema,rsi']);

  await press(page, 'More for Evening');
  await press(page, 'Delete');
  await expect(inDialog(page, 'Cancel')).toBeFocused();
  await press(page, 'Delete');
  await expect(dialog(page).getByRole('status')).toHaveText('Evening is deleted');
  // On the one that has come to its place.
  await expect(inDialog(page, /^Trend/)).toBeFocused();
  expect(await own(page)).toEqual([]);
  await page.keyboard.press('Escape');
  expect(await names(page)).toEqual(expect.arrayContaining(['EMA 12', 'EMA 26', 'RSI 14']));
});

test('two tabs: a set comes to the other one at once, and of two with the same name one stays', async ({
  page,
  context,
}) => {
  const other = await context.newPage();
  await Promise.all([mount(page, { user: 'ann' }), mount(other, { user: 'ann' })]);
  await openSets(other);
  await openSets(page);
  await saveAs(page, 'Morning');
  await expect(inDialog(other, /^Morning/)).toBeVisible();
  await saveAs(other, ' morning ');
  await expect(dialog(other)).toContainText('There is a set with this name');
  // What was typed is still there.
  await expect(field(other)).toHaveValue(' morning ');
  const both = [page, other].map((each) =>
    each.evaluate(() =>
      (window.api as ApiWithSets).sets.save('Noon').then(
        () => 'saved',
        (cause: Error) => cause.message,
      ),
    ),
  );
  expect((await Promise.all(both)).sort()).toEqual(['There is a set with this name', 'saved']);
  for (const each of [page, other]) {
    await expect.poll(() => own(each)).toEqual(['Morning: macd', 'Noon: macd']);
  }
});

test('a full disk: the trader reads why, and the name stays for the next try', async ({ page }) => {
  await mount(page, { user: 'ann' });
  await page.evaluate(() => {
    const { put } = IDBObjectStore.prototype;
    IDBObjectStore.prototype.put = () => {
      IDBObjectStore.prototype.put = put;
      throw new DOMException('full', 'QuotaExceededError');
    };
  });
  await openSets(page);
  await saveAs(page, 'Morning');
  await expect(dialog(page)).toContainText('There is no more space in this browser');
  await expect(field(page)).toHaveValue('Morning');
  expect(await own(page)).toEqual([]);
  await page.keyboard.press('Enter');
  await expect(inDialog(page, /^Morning/)).toBeVisible();
  expect(await own(page)).toEqual(['Morning: macd']);
});

test('on a shared computer each trader has their own sets, and `removeLocalData` takes those of one', async ({
  page,
}) => {
  const save = (name: string) => page.evaluate((name) => (window.api as ApiWithSets).sets.save(name), name);
  const there = async () => {
    await page.waitForFunction(() => !(window.api as ApiWithSets).sets.now.loading);
    return own(page);
  };
  await mount(page, { user: 'ann' });
  await save('Of Ann');
  await mount(page, { user: 'bob' });
  expect(await there()).toEqual([]);
  await save('Of Bob');
  await page.evaluate(async () => {
    window.chart.chart.destroy();
    await window.harness.removeLocalData('ann');
  });
  await mount(page, { user: 'ann' });
  expect(await there()).toEqual([]);
  await mount(page, { user: 'bob' });
  expect(await there()).toEqual(['Of Bob: macd']);
});

test('a set that another tab deletes while its name is typed: the trader reads why it is not renamed', async ({
  page,
  context,
}) => {
  const other = await context.newPage();
  await Promise.all([mount(page, { user: 'ann' }), mount(other, { user: 'ann' })]);
  await page.evaluate(() => (window.api as ApiWithSets).sets.save('Morning'));
  await other.evaluate(() => (window.api as ApiWithSets).sets.reload());
  await openSets(other);
  await press(other, 'More for Morning');
  await press(other, 'Rename');
  await page.evaluate(() => {
    // The other tab does not hear of it, as with a server that cannot tell.
    const { sets } = window.api as ApiWithSets;
    BroadcastChannel.prototype.postMessage = () => {};
    return sets.remove(sets.now.available[0]!);
  });
  await field(other).fill('Evening');
  await other.keyboard.press('Enter');
  await expect(dialog(other)).toContainText('This set was changed or deleted on another device');
  expect(await own(other)).toEqual([]);
});

test('a new chart begins with the set that was chosen for it, and one that was saved does not', async ({ page }) => {
  await mount(page, { user: 'ann' });
  await openSets(page);
  await press(page, 'More for Trend');
  await press(page, 'Use for new charts');
  await expect(inDialog(page, /^Trend/)).toContainText('For new charts');
  expect(await names(page)).not.toContain('EMA 26');
  await mount(page, { user: 'ann', first: 'EMA 26' });
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(() => names(page)).toContain('MACD 12 26 9');
  await mount(page, { user: 'ann', saved: { layout: { volume: { height: 0.3 } } } });
  await page.waitForTimeout(500);
  expect(await names(page)).not.toContain('EMA 26');
});

test('with layouts only the first one of a trader begins with that set', async ({ page }) => {
  const active = () => page.evaluate(() => window.api.active.map(({ id }) => id));
  await mount(page, { user: 'ann' });
  await openSets(page);
  await press(page, 'More for Trend');
  await press(page, 'Use for new charts');
  await expect(inDialog(page, /^Trend/)).toContainText('For new charts');
  await mount(page, { user: 'ann', first: 'EMA 26', keeps: true });
  expect(await active()).toEqual(['ema', 'ema', 'rsi']);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(active).toEqual(['macd']);
  // The layout has the list of the page now, and it stays.
  await mount(page, { user: 'ann', keeps: true });
  await page.waitForTimeout(500);
  expect(await active()).toEqual(['macd']);
});

test('in Polish, also while it is open, and nothing of it is English', async ({ page }) => {
  await mount(page, { user: 'ann', polish: true });
  await openSets(page);
  await expect(dialog(page)).toContainText('Zestawy wskaźników');
  await press(page, 'Zapisz obecne wskaźniki');
  await dialog(page).getByRole('textbox', { name: 'Nazwa' }).fill('Rano');
  await press(page, 'Zapisz');
  await press(page, 'Więcej: Rano');
  await expect(dialog(page).getByRole('button')).toHaveText([
    '',
    'Używaj na nowych wykresach',
    'Zmień nazwę',
    'Zaktualizuj z wykresu',
    'Usuń',
    '',
  ]);
  await page.evaluate(() => window.inEnglish());
  await expect(dialog(page).getByRole('button')).toHaveText([
    '',
    'Use for new charts',
    'Rename',
    'Update from chart',
    'Delete',
    '',
  ]);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 700 }, hasTouch: true });
  test('the dialog is at the bottom, with targets for a finger, and nothing of it is cut off', async ({ page }) => {
    await mount(page, { user: 'ann' });
    await openSets(page);
    for (const name of ['Save current indicators', 'More for Trend'] as const) {
      const box = (await inDialog(page, name).boundingBox())!;
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    }
    await page.waitForTimeout(550);
    await inDialog(page, 'More for Trend').tap();
    await expect(inDialog(page, 'Use for new charts')).toBeVisible();
    // Nothing of a row is cut off, also with the focus on it.
    await inDialog(page, 'Use for new charts').focus();
    const sideways = await inDialog(page, 'Use for new charts').evaluate((row: HTMLElement) => {
      const body = row.closest<HTMLElement>('[role=list]')!.parentElement!;
      return [body.scrollLeft, body.scrollWidth - body.clientWidth];
    });
    expect(sideways).toEqual([0, 0]);
    await page.waitForTimeout(550);
    await inDialog(page, 'Back').tap();
    await expect(inDialog(page, 'More for Trend')).toBeFocused();
  });
});
