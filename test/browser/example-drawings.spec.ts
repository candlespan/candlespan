// The example examples/gallery/drawings: what is stored of a drawing, and when it is not.
import { expect, test, type Page } from '@playwright/test';

const errors: string[] = [];

const plot = (page: Page) => page.locator('[aria-roledescription=chart]');
const list = (page: Page) =>
  page
    .locator('#list tbody tr')
    .evaluateAll((rows) => rows.map((row) => [...row.children].map((cell) => cell.textContent!)));
const stored = (page: Page) => page.locator('#stored');
const symbol = (page: Page, name: string) => page.getByRole('group', { name: 'Symbol' }).getByRole('button', { name });
const seen = (page: Page, name = 'ACME') =>
  expect(page.getByRole('group', { name: new RegExp(`^${name}, 1D, \\d`) })).toBeVisible({ timeout: 15_000 });

async function open(page: Page): Promise<void> {
  errors.length = 0;
  page.on('pageerror', (error) => void errors.push(String(error)));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  await page.goto('/examples/gallery/drawings/');
  await seen(page);
}
async function press(page: Page, ...keys: string[]): Promise<void> {
  await plot(page).focus();
  for (const key of keys) {
    await page.keyboard.press(key);
  }
}
/** The days of the bars that are 40 and 20 before the last one, and the last close, where the crosshair of the keys stands. */
const ends = (page: Page) =>
  page.evaluate(async () => {
    const { datafeed } = (await import(
      '/examples/gallery/made-up-days.ts' as string
    )) as typeof import('../../examples/gallery/made-up-days.ts');
    const { signal } = new AbortController();
    const all = await datafeed.getBars(
      { symbol: await datafeed.resolveSymbol('ACME', signal), interval: '1D', limit: 300 },
      signal,
    );
    return [all.at(-41)!, all.at(-21)!].map(({ time }) => [
      new Date(time).toISOString().slice(0, 10),
      all.at(-1)!.close.toFixed(2),
    ]);
  });

test.afterEach(() => expect(errors).toEqual([]));

test('the ends of a line are a day and a price: the same after another size, another symbol and a reload', async ({
  page,
}) => {
  await open(page);
  await expect(page.locator('#empty')).toBeVisible();
  await press(
    page,
    'Alt+t',
    ...Array<string>(4).fill('Shift+ArrowLeft'),
    'Enter',
    'Shift+ArrowRight',
    'Shift+ArrowRight',
    'Enter',
  );
  await expect(stored(page)).toHaveText('Stored in this browser.');
  const line = await list(page);
  const [from, to] = await ends(page);
  expect(line).toEqual([['Trend line', ...from!], to]);

  await page.setViewportSize({ width: 800, height: 500 });
  expect(await list(page)).toEqual(line);
  await symbol(page, 'ZETA').click();
  await expect(page.locator('#empty')).toBeVisible();
  await seen(page, 'ZETA');
  await symbol(page, 'ACME').click();
  await expect.poll(() => list(page)).toEqual(line);
  await seen(page);
  await page.getByRole('button', { name: 'Reload the page' }).click();
  await expect(stored(page)).toBeEmpty();
  await seen(page);
  expect(await list(page)).toEqual(line);
});

test('a save that fails is told until one works, and what was not stored is gone after a reload', async ({ page }) => {
  await open(page);
  const level = ['Alt+h', 'ArrowLeft', 'Enter'];
  await press(page, ...level);
  await expect(stored(page)).toHaveText('Stored in this browser.');
  const fail = page.getByRole('checkbox', { name: 'Simulate a failed save' });
  await fail.check();
  await press(page, 'Escape', 'Alt+v', 'ArrowLeft', 'Enter');
  await expect(stored(page)).toHaveText('save-failed: "onSave" threw: this is the simulated failure');
  await expect(page.locator('#list tbody tr')).toHaveCount(2);
  await page.reload();
  await seen(page);
  await expect(page.locator('#list tbody tr')).toHaveCount(1);

  await fail.check();
  await press(page, 'Alt+v', 'ArrowLeft', 'Enter');
  await expect(stored(page)).toContainText('save-failed');
  // The chart tries again as soon as it gets one that works.
  await fail.uncheck();
  await expect(stored(page)).toHaveText('Stored in this browser.');
  await page.reload();
  await seen(page);
  await expect(page.locator('#list tbody tr')).toHaveCount(2);
});
