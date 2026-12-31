// A button of the page at the chart: pressed once at a time, changed while it is there, and gone with its module.
import { expect, test, type Page } from '@playwright/test';
import type { CustomButtonApi, CustomButtonOptions } from '../../src/custom-button.ts';
import type { AnyModule } from '../../src/module-types.ts';
import { expectCandles, nextFrame, open } from './chart-setup.ts';
import { errors } from './modules-setup.ts';

declare global {
  interface Window {
    presses: { symbol: string; signal: AbortSignal; end(): void; fail(): void }[];
    buttons: Record<'first' | 'second', CustomButtonApi>;
  }
}

const ICON = 'M12 15V4M8 7l4-4 4 4M5 12v8h14v-8';

async function mount(
  page: Page,
  options: Partial<Omit<CustomButtonOptions, 'place'>> & { place?: 'top' | 'end' } = {},
  width = 900,
): Promise<void> {
  await open(page);
  await page.evaluate(
    ({ options, width }) => {
      const { customButton, language, mount } = window.harness;
      window.presses = [];
      const onPress: CustomButtonOptions['onPress'] = ({ state }, signal) =>
        new Promise<void>((end, reject) => {
          window.presses.push({ symbol: state.symbol, signal, end, fail: () => reject(new Error('no answer')) });
        });
      window.chart = mount({
        width,
        chart: {
          modules: [
            language({ locale: 'en-US', texts: { Deposit: 'Pay in' } }),
            customButton({ name: 'first', label: 'Deposit', onPress, ...options }),
            customButton({ name: 'second', label: 'Help', onPress() {} }),
          ],
        },
      });
      window.buttons = window.chart.chart.modules as unknown as typeof window.buttons;
    },
    { options, width },
  );
  await expectCandles(page);
}

const deposit = (page: Page) => page.getByRole('button', { name: 'Pay in' });
const presses = (page: Page) => page.evaluate(() => window.presses.length);
const css = (page: Page, name: string) =>
  deposit(page).evaluate((button, name) => getComputedStyle(button).getPropertyValue(name), name);

test('a press gets the symbol of now, and none counts before the first one has ended', async ({ page }) => {
  await mount(page);
  await expect(deposit(page)).toHaveAttribute('aria-busy', 'false');
  await deposit(page).focus();
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await expect(deposit(page)).toHaveAttribute('aria-busy', 'true');
  await expect(deposit(page)).toBeFocused();
  await deposit(page).click();
  expect(await presses(page)).toBe(1);
  await page.evaluate(() => {
    window.chart.chart.update({ symbol: 'MSFT' });
    window.presses[0]!.end();
  });
  await expect(deposit(page)).toHaveAttribute('aria-busy', 'false');
  await deposit(page).click();
  expect(await page.evaluate(() => window.presses.map(({ symbol }) => symbol))).toEqual(['AAPL', 'MSFT']);
  expect(await errors(page)).toEqual([]);
});

test('a failure reaches onError and the button works again, but not after the button is gone', async ({ page }) => {
  await mount(page);
  await deposit(page).click();
  await page.evaluate(() => window.presses[0]!.fail());
  await expect(deposit(page)).toHaveAttribute('aria-busy', 'false');
  expect(await errors(page)).toHaveLength(1);
  await deposit(page).click();
  const aborted = await page.evaluate(() => {
    window.chart.chart.update({ modules: [] });
    window.presses[1]!.fail();
    return window.presses[1]!.signal.aborted;
  });
  expect(aborted).toBe(true);
  await nextFrame(page);
  await expect(deposit(page)).toHaveCount(0);
  expect(await errors(page)).toHaveLength(1);
});

test('update: a switch, only an icon, off, the other end of the row. The other button stays as it is', async ({
  page,
}) => {
  await mount(page, { icon: ICON });
  const update = (changes: object) => page.evaluate((changes) => window.buttons.first.update(changes), changes);
  await expect(deposit(page)).not.toHaveAttribute('aria-pressed');
  await update({ pressed: true, iconOnly: true });
  await expect(deposit(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(deposit(page)).toHaveAttribute('title', 'Pay in');
  await expect(deposit(page)).toHaveText('');
  const { width, height } = (await deposit(page).boundingBox())!;
  // A circle of its own, no more in the capsule with the words.
  expect([width, height]).toEqual([36, 36]);
  await update({ disabled: true });
  await deposit(page).click({ force: true });
  expect(await presses(page)).toBe(0);
  const help = page.getByRole('button', { name: 'Help' });
  const [before, x] = [await help.boundingBox(), (await deposit(page).boundingBox())!.x];
  await page.evaluate(() => window.buttons.first.update({ place: 'top', disabled: undefined }));
  expect((await deposit(page).boundingBox())!.x).toBeLessThan(x);
  expect(await help.boundingBox()).toEqual(before);
  await deposit(page).click();
  expect(await presses(page)).toBe(1);
  await page.evaluate(() => window.buttons.second.focus());
  await expect(help).toBeFocused();
});

for (const change of [{ look: 'primary' }, { icon: ICON, iconOnly: true }] as const) {
  test(`a button that gets ${Object.keys(change).join(' and ')} stands where a new one would, and keeps the focus`, async ({
    page,
  }) => {
    /** Of both buttons, and of the capsules around them. */
    const places = () =>
      page.getByRole('button', { name: /^(Pay in|Help)$/ }).evaluateAll((all) =>
        all.map((button) =>
          [button, button.parentElement!].map((each) => {
            const { x, y, width, height } = each.getBoundingClientRect();
            return [x, y, width, height];
          }),
        ),
      );
    await mount(page, change);
    const wanted = await places();
    expect(wanted).toHaveLength(2);
    await mount(page);
    await deposit(page).focus();
    await page.evaluate((change) => window.buttons.first.update(change), change);
    await expect(deposit(page)).toBeFocused();
    expect(await places()).toEqual(wanted);
  });
}

test('primary: the colors of the theme, and it keeps them under the mouse. In the dock it is 48 px high', async ({
  page,
}) => {
  await mount(page, { look: 'primary' }, 390);
  const [fill, text] = [await css(page, 'background-color'), await css(page, 'color')];
  expect([fill, text]).toEqual(['rgb(255, 255, 255)', 'rgb(0, 0, 0)']);
  await deposit(page).hover();
  expect(await css(page, 'background-color')).toBe(fill);
  expect((await deposit(page).boundingBox())!.height).toBe(48);
  await expect(page.locator('[data-part=dock]').getByRole('button')).toHaveCount(2);
});

test('more buttons than the row is wide stand in two lines inside of the chart, and in the dock in one', async ({
  page,
}) => {
  await mount(page, {}, 660);
  await page.evaluate(() => {
    const { customButton } = window.harness;
    const labels = ['Indicators', 'Drawings', 'Layouts', 'Alerts', 'Events', 'Market info', 'Compare', 'Script editor'];
    const modules = labels.map((label, i) => customButton({ name: `own${i}`, label, onPress() {} }));
    window.chart.chart.update({ modules: modules as unknown as AnyModule[] });
  });
  const lines = async (width: number) => {
    await page.evaluate((width) => (window.chart.box.style.width = `${width}px`), width);
    for (let i = 0; i < 4; i++) {
      await nextFrame(page);
    }
    return page.evaluate(() => {
      const chart = window.chart.box.getBoundingClientRect();
      const places = [...window.chart.box.querySelectorAll('[data-part=capsule] button')].map((each) =>
        each.getBoundingClientRect(),
      );
      return {
        lines: new Set(places.map(({ top }) => Math.round(top))).size,
        isInside: places.every(({ left, right }) => left >= chart.left && right <= chart.right),
      };
    });
  };
  expect(await lines(660)).toEqual({ lines: 2, isInside: true });
  expect(await lines(390)).toMatchObject({ lines: 1 });
  expect(await lines(1000)).toEqual({ lines: 1, isInside: true });
  expect(await errors(page)).toEqual([]);
});
