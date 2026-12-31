// A choice, a price and a switch in the settings of an indicator.
import { expect, test, type Page } from '@playwright/test';
import { nextFrame } from './chart-setup.ts';
import { choiceIn, choose } from './choose.ts';
import { button, field, form, isInside, mountIndicators, names, openForm } from './indicators-setup.ts';
import { errors } from './modules-setup.ts';

/** Its line is what the inputs say: 5, and 100 more for "simple", 1000 for a switch that is on, and 10,000 for another price than the last one. */
async function mount(page: Page, look: { polish?: boolean; width?: number } = {}): Promise<void> {
  await mountIndicators(page, [], look);
  await page.evaluate(() => {
    const { defineIndicator } = window.harness;
    const chosen = defineIndicator({
      id: 'chosen',
      name: 'Chosen',
      pane: 'own',
      plots: { value: { type: 'columns' } },
      warmup: () => 0,
      inputs: {
        length: { type: 'integer', label: 'Length', default: 5, min: 1 },
        kind: {
          type: 'choice',
          label: 'Kind',
          options: ['simple', 'fast'],
          default: 'fast',
          labels: { fast: 'Newer bars count more' },
        },
        price: { type: 'source', label: 'Price', default: 'close' },
        wait: { type: 'switch', label: 'Wait', default: false },
      },
      validate: ({ length, kind }) => (length > 50 && kind === 'simple' ? 'Too long' : null),
      calculate: (bars, { length, kind, price, wait }) => ({
        value: bars.map(
          () => length + (kind === 'simple' ? 100 : 0) + (wait ? 1000 : 0) + (price === 'close' ? 0 : 10_000),
        ),
      }),
    });
    window.api.update({ available: [chosen as never] });
    window.api.add({ id: 'chosen' });
  });
  await nextFrame(page);
}

const choice = (page: Page, name: string) => choiceIn(form(page), name);
const inputs = (page: Page) => page.evaluate(() => window.api.active[0]!.inputs);
const value = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-part=legend-row]')].at(-1)!.textContent!.replace(/[^\d.]/g, ''),
  );

test('a choice, a price and a switch are on the chart at once, and "Reset" takes them back', async ({ page }) => {
  await mount(page);
  // Only the numbers are in the title.
  expect(await names(page)).toContain('Chosen 5');
  await openForm(page, 'Chosen 5');
  await expect(choice(page, 'Kind')).toHaveText('Newer bars count more');
  await choose(choice(page, 'Kind'), 'simple');
  await choose(choice(page, 'Price'), 'Typical price');
  // A press on its words turns it too.
  await form(page).getByText('Wait', { exact: true }).click();
  await expect(form(page).getByRole('switch', { name: 'Wait' })).toBeChecked();
  await nextFrame(page);
  expect(await inputs(page)).toEqual({ length: 5, kind: 'simple', price: 'typical', wait: true });
  expect(await value(page)).toContain('11105');
  await button(page, 'Reset').click();
  await expect(form(page).getByRole('switch', { name: 'Wait' })).not.toBeChecked();
  await expect(choice(page, 'Kind')).toHaveText('Newer bars count more');
  await expect(choice(page, 'Price')).toHaveText('Close price');
  expect(await inputs(page)).toEqual({ length: 5, kind: 'fast', price: 'close', wait: false });
  expect(await errors(page)).toEqual([]);
});

test('a rule between a number and a choice: the reason stands at the choice, and the chart keeps what it had', async ({
  page,
}) => {
  await mount(page);
  await openForm(page, 'Chosen 5');
  await field(page, 'Length').fill('60');
  // As a trader does, whose field for the length is left then.
  await choose(choice(page, 'Kind'), 'simple');
  await expect(choice(page, 'Kind')).toHaveAccessibleDescription('Too long');
  expect(await inputs(page)).toMatchObject({ length: 60, kind: 'fast' });
  await choose(choice(page, 'Kind'), 'Newer bars count more');
  await expect(choice(page, 'Kind')).toHaveAccessibleDescription('');
});

test('with the keyboard: Space turns the switch, and Escape closes', async ({ page }) => {
  await mount(page);
  await openForm(page, 'Chosen 5');
  await form(page).getByRole('switch', { name: 'Wait' }).focus();
  await page.keyboard.press('Space');
  expect(await inputs(page)).toMatchObject({ wait: true });
  await page.keyboard.press('Escape');
  await expect(form(page)).toHaveCount(0);
});

test('an input and an option with a name that every object has', async ({ page }) => {
  await mountIndicators(page, []);
  await page.evaluate(() => {
    const own = window.harness.defineIndicator({
      id: 'own',
      name: 'Own',
      pane: 'own',
      plots: { value: { type: 'columns' } },
      inputs: { constructor: { type: 'choice', label: 'Kind', options: ['constructor', 'b'], default: 'constructor' } },
      warmup: () => 0,
      calculate: (bars) => ({ value: bars.map(() => 1) }),
    });
    window.api.update({ available: [own as never] });
    window.api.add({ id: 'own' });
  });
  await nextFrame(page);
  await openForm(page, 'Own');
  await expect(choice(page, 'Kind')).toHaveText('constructor');
  await expect(form(page)).not.toContainText('native code');
  expect(await errors(page)).toEqual([]);
});

test.describe('on a phone, in Polish', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test('the prices have Polish names, and everything stays inside of the form', async ({ page }) => {
    await mount(page, { polish: true, width: 374 });
    await button(page, 'Ustawienia Chosen 5').focus();
    await page.keyboard.press('Enter');
    await choice(page, 'Cena').click();
    await expect(page.getByRole('menuitemradio').first()).toHaveText('Cena otwarcia');
    await page.keyboard.press('Escape');
    expect(await isInside(page, 'dialog')).toBe(true);
    const [box, inside] = [await form(page).boundingBox(), await choice(page, 'Cena').boundingBox()];
    expect(inside!.x + inside!.width).toBeLessThanOrEqual(box!.x + box!.width - 10);
  });
});
