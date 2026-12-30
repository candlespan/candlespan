// `update` of the modules that a page moves around, or gives other options, while the chart runs.
import { expect, test, type Page } from '@playwright/test';
import { nextFrame, open } from './chart-setup.ts';
import { errors } from './modules-setup.ts';

interface Api {
  update(options: object): void;
}

/** All of them at the chart, and a header of the page. */
async function mount(page: Page): Promise<void> {
  await open(page);
  await page.evaluate(() => {
    const { harness } = window;
    const header = document.createElement('header');
    Object.assign(header.style, { position: 'relative', zIndex: '1', display: 'flex', width: '900px' });
    document.body.prepend(header);
    const store = harness.layoutStore({ here: harness.localLayouts('ann') });
    const since = async () => ({ price: 100, day: '2026-12-23' });
    window.chart = harness.mount({
      width: 900,
      height: 400,
      bare: true,
      chart: {
        modules: [
          harness.quote({ since }),
          harness.navigation(),
          harness.intervalMenu({ favorites: ['1D'] }),
          harness.layouts({ store, chart: 'main' }),
        ],
      },
    });
  });
  await expect(quote(page)).toContainText('since Dec 23');
}

/** Gives a module other options. 'header' as a place is that of the page. Returns what it throws. */
const update = async (page: Page, name: string, options: object) => {
  const thrown = await page.evaluate(
    ([name, options]) => {
      const { chart } = window.chart;
      const place = 'place' in options && options.place === 'header' ? { place: document.querySelector('header') } : {};
      try {
        (chart.modules as unknown as Record<string, Api>)[name]!.update({ ...options, ...place });
        return null;
      } catch (error) {
        return String(error);
      }
    },
    [name, options] as const,
  );
  await nextFrame(page);
  return thrown;
};

const quote = (page: Page) => page.locator('[data-part=quote]');
const date = (page: Page) => page.getByRole('button', { name: 'Go to a date' });
const interval = (page: Page) => page.getByRole('button', { name: /^Interval, / });
const favorites = (page: Page) => page.getByRole('group', { name: 'Favorites' }).getByRole('button');
const layouts = (page: Page) => page.getByRole('button', { name: 'Layouts', exact: true });

test('`place` moves each of them into the page and back, and it still works there', async ({ page }) => {
  await mount(page);
  const [header, row] = [page.locator('header'), page.locator('[data-part=top-row]')];
  const all = { quote, navigation: date, intervalMenu: interval, layouts };
  for (const [name, part] of Object.entries(all)) {
    expect(await update(page, name, { place: 'header' }), name).toBeNull();
    await expect(header.locator(part(page)), name).toBeVisible();
  }
  await expect(quote(page)).toContainText('since Dec 23');
  for (const opener of [date, interval, layouts]) {
    await opener(page).click();
    await expect(header.getByRole('menu').or(header.getByRole('dialog'))).toBeVisible();
    await page.keyboard.press('Escape');
  }
  for (const [name, part] of Object.entries(all)) {
    await update(page, name, { place: undefined });
    await expect(row.locator(part(page)), name).toBeVisible();
  }
  await expect(header.locator('button')).toHaveCount(0);
  expect(await errors(page)).toEqual([]);
});

test('the other options: another base, no button, other intervals and favorites', async ({ page }) => {
  await mount(page);
  await expect(quote(page)).toContainText('+2.86');
  await page.evaluate(() =>
    (window.chart.chart.modules as unknown as Record<string, Api>).quote!.update({
      since: async () => ({ price: 101.86, day: '2026-12-22' }),
    }),
  );
  await expect(quote(page)).toContainText('+1.00');
  await expect(quote(page)).toContainText('since Dec 22');
  await update(page, 'quote', { since: undefined });
  await expect(quote(page)).not.toContainText('since');

  await update(page, 'navigation', { controls: false });
  await expect(date(page)).toHaveCount(0);
  await update(page, 'navigation', { controls: true });
  await expect(date(page)).toBeVisible();
  await update(page, 'layouts', { controls: false });
  await expect(layouts(page)).toHaveCount(0);

  await update(page, 'intervalMenu', { favorites: ['1h', '1D'] });
  await expect(favorites(page)).toHaveText(['1h', '1D']);
  await update(page, 'intervalMenu', { favorites: [{ key: '1D' }] });
  await expect(favorites(page)).toHaveText(['1D']);
  await update(page, 'intervalMenu', { available: ['1D'] });
  await interval(page).click();
  await expect(page.getByRole('menuitemradio')).toHaveText(['1D']);
  await update(page, 'intervalMenu', { controls: false });
  await expect(interval(page)).toHaveCount(0);
  await expect(page.getByRole('menuitemradio')).toHaveCount(0);
  await update(page, 'intervalMenu', { controls: true });
  await expect(interval(page)).toBeVisible();
  expect(await errors(page)).toEqual([]);
});

test('a wrong one throws, and nothing changes', async ({ page }) => {
  await mount(page);
  for (const name of ['quote', 'navigation', 'intervalMenu', 'layouts']) {
    expect(await update(page, name, { plce: 'top' })).toBe(`TypeError: ${name}: unknown option "plce"`);
    expect(await update(page, name, { place: 'side' })).toContain(`${name}: "place" must be`);
  }
  expect(await update(page, 'layouts', { chart: 'other' })).toContain('"store" and "chart" cannot be updated');
  expect(await update(page, 'intervalMenu', { place: 'header', favorites: ['x'] })).toContain('which is no interval');
  await expect(page.locator('header button')).toHaveCount(0);
});
