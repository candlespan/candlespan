// What stands in the fields of the settings, and what the chart has. A field that says something else has to say why.
import { expect, test, type Page } from '@playwright/test';
import type { ActiveIndicator } from '../../src/indicators.ts';
import { nextFrame, openList } from './chart-setup.ts';
import { button, field, form, mountIndicators, names, openForm, saved, setLook } from './indicators-setup.ts';
import { errors } from './modules-setup.ts';

const RULE = 'The fast length has to be below the slow one';

const inputs = (page: Page) => page.evaluate(() => window.api.active[0]!.inputs);
const change = (page: Page, inputs: Record<string, number | string>) =>
  page.evaluate((inputs) => window.api.change(window.api.active[0]!, { inputs }), inputs);

/** With the keys of a keyboard, one after the other: `fill` would be one single change. */
async function type(page: Page, name: string, text: string): Promise<void> {
  await field(page, name).focus();
  await field(page, name).selectText();
  await page.keyboard.type(text);
}

test('a text that is refused brings back what the chart had before it, and not its own beginning', async ({ page }) => {
  await mountIndicators(page, [{ id: 'sma' }]);
  for (const [text, reason] of [
    ['501', 'At most 500'],
    ['1000', 'At most 500'],
    ['2.5', 'Whole numbers only'],
    ['1,000', 'Whole numbers only'],
    ['1.000', 'Whole numbers only'],
    ['1,000,000', 'Whole numbers only'],
    ['12abc', 'Not a number'],
  ] as const) {
    await openForm(page, 'SMA 20');
    await type(page, 'Length', text);
    await expect(field(page, 'Length')).toHaveValue(text);
    await expect(field(page, 'Length')).toHaveAccessibleDescription(reason);
    await expect(field(page, 'Length')).toHaveAttribute('aria-invalid', 'true');
    expect(await names(page)).toEqual(['SMA 20']);
    await page.keyboard.press('Escape');
    // Nor is it what the page has stored.
    expect((await saved(page)).at(-1)).toBe('sma 20');
  }
  // A text that is only cleared.
  await openForm(page, 'SMA 20');
  await type(page, 'Length', '5');
  expect(await names(page)).toEqual(['SMA 5']);
  await page.keyboard.press('Backspace');
  await expect(field(page, 'Length')).toHaveAccessibleDescription('Not a number');
  expect(await names(page)).toEqual(['SMA 20']);
  // A key less, and it fits.
  await page.keyboard.type('501');
  expect(await names(page)).toEqual(['SMA 20']);
  await page.keyboard.press('Backspace');
  await expect(field(page, 'Length')).toHaveAccessibleDescription('');
  expect(await names(page)).toEqual(['SMA 50']);
  // What was there before is what was there when the field got the focus the last time.
  await type(page, 'Line width', '2');
  await type(page, 'Length', '501');
  expect(await inputs(page)).toMatchObject({ length: 50, width: 2 });
  expect(await errors(page)).toEqual([]);
});

test('a broken rule brings back what the chart had before it too, and each field that is held back says why', async ({
  page,
}) => {
  await mountIndicators(page, [{ id: 'macd' }]);
  await openForm(page, 'MACD 12 26 9');
  await type(page, 'Fast length', '30');
  await expect(field(page, 'Fast length')).toHaveAccessibleDescription(RULE);
  expect(await names(page)).toEqual(['MACD 12 26 9']);
  await type(page, 'Slow length', '4');
  for (const name of ['Fast length', 'Slow length']) {
    await expect(field(page, name)).toHaveAccessibleDescription(RULE);
  }
  expect(await names(page)).toEqual(['MACD 12 26 9']);
  // Now both fit, then not any more, and then again.
  for (const [key, title] of [
    ['0', 'MACD 30 40 9'],
    ['Backspace', 'MACD 12 26 9'],
    ['5', 'MACD 30 45 9'],
  ] as const) {
    await page.keyboard.press(key);
    expect(await names(page)).toEqual([title]);
  }
  for (const name of ['Fast length', 'Slow length']) {
    await expect(field(page, name)).toHaveAccessibleDescription('');
  }
  await expect(field(page, 'Fast length')).toHaveValue('30');
  // Somebody else's change of another indicator is none of this one.
  await type(page, 'Signal length', '5x');
  await field(page, 'Slow length').focus();
  await page.evaluate(() => window.api.add({ id: 'rsi' }));
  await expect(field(page, 'Signal length')).toHaveValue('5x');
  await expect(field(page, 'Signal length')).toHaveAccessibleDescription('Not a number');
  // Both are what the chart had before now.
  await type(page, 'Slow length', '45x');
  await expect(field(page, 'Slow length')).toHaveAccessibleDescription('Not a number');
  await expect(field(page, 'Fast length')).toHaveAccessibleDescription('');
  expect(await names(page)).toEqual(['MACD 30 45 9', 'RSI 14']);
});

test('onChange that limits a value: the field shows the limit as soon as nobody types in it', async ({ page }) => {
  await mountIndicators(page, [{ id: 'sma' }]);
  await page.evaluate(() => {
    const { api } = window;
    const limits = { min: 10, max: 100 };
    api.update({
      onChange: (active: readonly ActiveIndicator[]) => {
        window.saved.push(JSON.stringify(active));
        const length = Number(active[0]!.inputs!.length);
        const limited = Math.min(limits.max, Math.max(limits.min, length));
        if (limited !== length) {
          api.change(api.active[0]!, { inputs: { length: limited } });
        }
      },
    });
  });
  await openForm(page, 'SMA 20');
  // 5 is 10 for the chart, but the field has to stay as it is, or 50 could never be typed.
  await type(page, 'Length', '50');
  expect(await names(page)).toEqual(['SMA 50']);
  // Refused, so it goes back to what was there before the typing, and not to the limit for its beginning.
  await type(page, 'Length', '501');
  expect(await names(page)).toEqual(['SMA 20']);
  await type(page, 'Length', '500');
  expect(await names(page)).toEqual(['SMA 100']);
  await field(page, 'Line width').focus();
  await expect(field(page, 'Length')).toHaveValue('100');
  await expect(field(page, 'Length')).toHaveAttribute('aria-invalid', 'false');
  await page.evaluate(() => (window.saved.length = 0));
  await type(page, 'Line width', '3');
  expect(await inputs(page)).toMatchObject({ length: 100, width: 3 });
  expect(await saved(page)).toEqual(['sma 100']);
});

test('a change through the API is in the form, but not under the hands of somebody who types, and is never taken back', async ({
  page,
}) => {
  await mountIndicators(page, [{ id: 'macd' }]);
  await openForm(page, 'MACD 12 26 9');
  await type(page, 'Fast length', '5');
  await change(page, { fast: 8, slow: 30, macdColor: '#ff0000' });
  await expect(field(page, 'Slow length')).toHaveValue('30');
  await expect(field(page, 'MACD color')).toHaveText('#ff0000');
  await expect(field(page, 'Fast length')).toHaveValue('5');
  await type(page, 'Signal length', '7');
  await expect(field(page, 'Fast length')).toHaveValue('8');
  expect(await inputs(page)).toMatchObject({ fast: 8, slow: 30, signal: 7, macdColor: '#ff0000' });
  // What a refused text goes back to is what the chart has now, too.
  await type(page, 'Signal length', '6');
  await change(page, { signal: 11 });
  await page.keyboard.type('x');
  await expect(field(page, 'Signal length')).toHaveValue('6x');
  expect(await names(page)).toEqual(['MACD 8 30 11']);
});

test('a change through the API while a value is held back: its field shows what the chart has', async ({ page }) => {
  await mountIndicators(page, [{ id: 'macd' }]);
  await openForm(page, 'MACD 12 26 9');
  await type(page, 'Fast length', '30');
  await field(page, 'Signal length').focus();
  await expect(field(page, 'Fast length')).toHaveValue('30');
  await expect(field(page, 'Fast length')).toHaveAccessibleDescription(RULE);
  await change(page, { slow: 40 });
  await expect(field(page, 'Fast length')).toHaveValue('12');
  await expect(field(page, 'Fast length')).toHaveAccessibleDescription('');
  await type(page, 'Signal length', '5');
  expect(await names(page)).toEqual(['MACD 12 40 5']);
});

test('a color that is chosen without the focus, as in Safari: the field shows what the chart has', async ({ page }) => {
  await mountIndicators(page, [{ id: 'sma' }]);
  await page.evaluate(() => {
    const { api } = window;
    api.update({
      onChange: ([first]: readonly ActiveIndicator[]) => {
        if (first!.inputs!.color === '#ff0000') {
          api.change(api.active[0]!, { inputs: { color: '#00ff00' } });
        }
      },
    });
  });
  await openForm(page, 'SMA 20');
  const choose = (color: string) =>
    field(page, 'Color').evaluate((each, color) => {
      (each as HTMLButtonElement).value = color;
      each.dispatchEvent(new Event('input'));
    }, color);
  await choose('#0000ff');
  expect((await inputs(page)).color).toBe('#0000ff');
  await choose('#ff0000');
  await expect(field(page, 'Color')).toHaveText('#00ff00');
  await change(page, { color: '#112233' });
  await expect(field(page, 'Color')).toHaveText('#112233');
  await expect(field(page, 'Length')).toBeFocused();
});

test('1,75 is 1.75, and says so when somebody leaves it, while 1,750 could also be a thousand', async ({ page }) => {
  await mountIndicators(page, [{ id: 'sma' }]);
  await openForm(page, 'SMA 20');
  await type(page, 'Line width', '1,750');
  await field(page, 'Length').focus();
  await expect(field(page, 'Line width')).toHaveValue('1,750');
  await expect(field(page, 'Line width')).toHaveAccessibleDescription('Can be read as 1.750 or 1,750');
  expect((await inputs(page)).width).toBe(1.5);
  await type(page, 'Line width', '1,75');
  expect((await inputs(page)).width).toBe(1.75);
  await field(page, 'Length').focus();
  await expect(field(page, 'Line width')).toHaveValue('1.75');
  // One that is wrong stays, with its reason.
  await type(page, 'Line width', '1,750.5');
  await field(page, 'Length').focus();
  await expect(field(page, 'Line width')).toHaveValue('1,750.5');
  await expect(field(page, 'Line width')).toHaveAccessibleDescription('Not a number');
  expect((await inputs(page)).width).toBe(1.75);
});

test('in Polish the fields and the reasons have a decimal comma and no separator of thousands, and both signs can be typed', async ({
  page,
}) => {
  await mountIndicators(page, [], { polish: true });
  await page.evaluate(() => {
    const { defineIndicator, sma } = window.harness;
    const factor = { type: 'number', label: 'Factor', default: 12345.5, max: 20000.5 } as const;
    window.api.update({ available: [defineIndicator({ ...sma, inputs: { ...sma.inputs, factor } } as never)] });
    window.api.add({ id: 'sma' });
  });
  await nextFrame(page);
  await openList(page);
  await page.getByRole('button', { name: /^Ustawienia/ }).focus();
  await page.keyboard.press('Enter');
  const width = 'Grubość linii';
  await expect(field(page, width)).toHaveValue('1,5');
  await expect(field(page, 'Factor')).toHaveValue('12345,5');
  for (const text of ['2,5', '2.5']) {
    await type(page, width, '1');
    await type(page, width, text);
    expect((await inputs(page)).width).toBe(2.5);
    await field(page, 'Długość').focus();
    await expect(field(page, width)).toHaveValue('2,5');
  }
  await type(page, width, '0,1');
  await expect(field(page, width)).toHaveAccessibleDescription('Co najmniej 0,5');
  await type(page, 'Factor', '30000');
  await expect(field(page, 'Factor')).toHaveAccessibleDescription('Co najwyżej 20000,5');
  // Another language while the form is open. What was typed stays.
  await setLook(page, {});
  await expect(field(page, 'Line width')).toHaveValue('0,1');
  await expect(field(page, 'Line width')).toHaveAccessibleDescription('At least 0.5');
  await button(page, 'Reset').click();
  await expect(field(page, 'Line width')).toHaveValue('1.5');
  await setLook(page, { polish: true });
  await expect(field(page, width)).toHaveValue('1,5');
  await expect(form(page).locator('[aria-invalid=true]')).toHaveCount(0);
});
