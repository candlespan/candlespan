// What a module can do with its elements in the row above the chart, and with the buttons in its legend row.
import { expect, test, type Page } from '@playwright/test';
import type { LegendRow } from '../../src/module-types.ts';
import { expectCandles, nextFrame, pressAt } from './chart-setup.ts';
import { chartRoot, menuButton, mountIndicators } from './indicators-setup.ts';
import { errors, mountStudies, rows } from './modules-setup.ts';

type Actions = NonNullable<LegendRow['actions']>;

const topRow = (page: Page) => page.locator('[data-part=top-row]');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

declare global {
  interface Window {
    row: { key?: string; label: string; buttons: string[] }; // what the study in window.studies[0] shows
    pressed: string[];
    pressedButton: HTMLElement;
  }
}

/** A study whose legend row a test can change through window.row. Its buttons tell in window.pressed that they ran. */
async function mountRow(page: Page, row: Window['row']): Promise<void> {
  await mountStudies(page);
  await page.evaluate((row) => {
    window.row = row;
    window.pressed = [];
    const actions = (): Actions =>
      window.row.buttons.map((label) => ({
        icon: label.startsWith('Remove') ? 'remove' : 'settings',
        label,
        run(button) {
          window.pressed.push(label);
          window.pressedButton = button;
        },
      }));
    const legend = () => ({ key: window.row.key, label: window.row.label, values: [], actions: actions() });
    window.studies = [window.harness.study('test', { own: true, layer: { legend } })];
    window.chart.chart.update({ modules: window.studies });
  }, row);
  await expectCandles(page);
  await nextFrame(page);
}

const change = async (page: Page, row: Partial<Window['row']>) => {
  await page.evaluate((row) => {
    Object.assign(window.row, row);
    window.studies[0]!.seen.chart!.redraw();
  }, row);
  await nextFrame(page);
};

test('an element that is taken back leaves no empty row', async ({ page }) => {
  await mountStudies(page);
  const height = () => page.evaluate(() => window.chart.canvas('base').getBoundingClientRect().height);
  await page.evaluate(() => {
    const { chart } = window.studies[0]!.seen;
    const add = (id: string) => chart!.addElement('top', Object.assign(document.createElement('input'), { id }));
    Object.assign(window, { removals: [add('a'), add('b')] });
  });
  const remove = (index: number) =>
    page.evaluate((index) => (window as unknown as { removals: (() => void)[] }).removals[index]!(), index);
  await nextFrame(page);
  expect(await height()).toBeLessThan(500);
  await remove(0);
  await expect(topRow(page).locator('input')).toHaveCount(1);
  await remove(1);
  await expect(topRow(page)).toHaveCount(0);
  await nextFrame(page);
  expect(await height()).toBe(500);

  // The menu of our indicators, too.
  await mountIndicators(page, [{ id: 'sma' }]);
  expect(await height()).toBe(444);
  await page.evaluate(() => window.api.update({ controls: false }));
  await expect(topRow(page)).toHaveCount(0);
  await nextFrame(page);
  expect(await height()).toBe(500);
  await page.evaluate(() => window.api.update({ controls: true }));
  await expect(menuButton(page)).toBeVisible();
});

test('focus() of a module gives the chart the focus, and the page stays where it is', async ({ page }) => {
  await mountStudies(page);
  await page.evaluate(() => {
    window.chart.box.style.marginTop = '3000px';
    window.studies[0]!.seen.chart!.focus();
  });
  await expect(page.locator('[role=group]')).toBeFocused();
  expect(await page.evaluate(() => scrollY)).toBe(0);
});

test('a row with a key keeps the focused button when its label changes', async ({ page }) => {
  await mountRow(page, { key: 'sma', label: 'SMA 20', buttons: ['Settings of SMA 20', 'Remove SMA 20'] });
  await button(page, 'Remove SMA 20').focus();
  await page.evaluate(() => Object.assign(window, { before: document.activeElement }));
  await change(page, { label: 'SMA 50', buttons: ['Settings of SMA 50', 'Remove SMA 50'] });
  expect(await rows(page)).toEqual(['SMA 50']);
  await expect(button(page, 'Remove SMA 50')).toBeFocused();
  await expect(button(page, 'Remove SMA 50')).toHaveAttribute('title', 'Remove SMA 50');
  expect(await page.evaluate(() => document.activeElement === (window as unknown as { before: Element }).before)).toBe(
    true,
  );
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => window.pressed)).toEqual(['Remove SMA 50']);
  // It never becomes the button for something else, even if that has taken its place.
  await change(page, { buttons: ['Settings of SMA 50'] });
  await expect(page.locator('[role=group]')).toBeFocused();

  // Another key is about something else, and so is another label without a key.
  for (const [from, to] of [
    [
      { key: 'a', label: 'A' },
      { key: 'b', label: 'A' },
    ],
    [
      { key: undefined, label: 'A' },
      { key: undefined, label: 'B' },
    ],
  ] as const) {
    await mountRow(page, { ...from, buttons: ['Remove'] });
    await button(page, 'Remove').focus();
    await change(page, to);
    await expect(page.locator('[role=group]')).toBeFocused();
  }
});

test('run gets the button that was pressed, also in a shadow root', async ({ page }) => {
  await mountRow(page, { label: 'SMA', buttons: ['Settings', 'Remove'] });
  await page.evaluate(() => {
    const host = document.createElement('div');
    window.chart.box.replaceWith(host);
    host.attachShadow({ mode: 'open' }).append(window.chart.box);
  });
  await nextFrame(page);
  for (const name of ['Settings', 'Remove']) {
    await button(page, name).focus();
    await page.keyboard.press('Enter');
    expect(await page.evaluate(() => window.pressedButton.ariaLabel)).toBe(name);
    // The real one: it can take the focus again.
    await button(page, name).evaluate((each) => each.blur());
    await page.evaluate(() => window.pressedButton.focus());
    await expect(button(page, name)).toBeFocused();
  }
  expect(await errors(page)).toEqual([]);
});

test('without a key the label of the row is its key: a button whose own label changes keeps the focus', async ({
  page,
}) => {
  await mountRow(page, { label: 'Alerts', buttons: ['Mute'] });
  await button(page, 'Mute').focus();
  await change(page, { buttons: ['Unmute'] });
  await expect(button(page, 'Unmute')).toBeFocused();
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => window.pressed)).toEqual(['Unmute']);
});

test('the second tap of a double tap runs nothing if another button is under the finger now, and nor does a held Enter', async ({
  page,
}) => {
  await mountRow(page, { label: 'A', buttons: ['Remove A', 'Settings of A'] });
  const pressed = () => page.evaluate(() => window.pressed.splice(0));
  const place = (await button(page, 'Remove A').boundingBox())!;
  const [x, y] = [place.x + 12, place.y + 12];
  await page.mouse.move(x, y);
  await pressAt(page, 10_000);
  await page.mouse.click(x, y);
  // The next row moves up.
  await change(page, { label: 'B', buttons: ['Remove B', 'Settings of B'] });
  await pressAt(page, 10_250);
  // It is about when the finger came. A page that is slow hears of it later, and that is when people tap twice.
  await page.evaluate(() => (performance.now = () => 10_900));
  await page.mouse.click(x, y);
  expect(await pressed()).toEqual(['Remove A']);
  // Somebody who presses the one next to it has meant that one.
  await page.mouse.click(x + 26, y);
  expect(await pressed()).toEqual(['Settings of B']);
  // And so has somebody who waits, or presses the same one twice.
  await pressAt(page, 10_600);
  await page.mouse.click(x, y);
  await page.mouse.click(x, y);
  expect(await pressed()).toEqual(['Remove B', 'Remove B']);
  // A key has no place, so it cannot be meant for what was there before.
  await button(page, 'Settings of B').focus();
  await page.keyboard.press('Enter');
  await button(page, 'Remove B').focus();
  await page.keyboard.press('Space');
  expect(await pressed()).toEqual(['Settings of B', 'Remove B']);
  for (let i = 0; i < 4; i++) {
    await page.keyboard.down('Enter');
  }
  await page.keyboard.up('Enter');
  expect(await pressed()).toEqual(['Remove B']);
});

test('the second tap of a double tap does not reach what the same button is about after the first', async ({
  page,
}) => {
  await mountRow(page, { label: 'Alerts', buttons: ['Remove the alert at 100'] });
  const place = (await button(page, 'Remove the alert at 100').boundingBox())!;
  await pressAt(page, 10_000);
  await page.mouse.click(place.x + 12, place.y + 12);
  await change(page, { buttons: ['Remove the alert at 90'] });
  await pressAt(page, 10_250);
  await page.mouse.click(place.x + 12, place.y + 12);
  expect(await page.evaluate(() => window.pressed)).toEqual(['Remove the alert at 100']);
});

test('a popup as high as --candlespan-height allows ends inside the chart, also after a resize', async ({ page }) => {
  await mountStudies(page);
  await page.evaluate(() => {
    const element = document.createElement('div');
    element.style.height = '28px';
    const popup = element.appendChild(document.createElement('div'));
    popup.id = 'popup';
    Object.assign(popup.style, {
      position: 'absolute',
      top: '100%',
      left: '0',
      width: '100px',
      height: '2000px',
      boxSizing: 'border-box',
      maxHeight: 'var(--candlespan-height)',
      background: 'var(--candlespan-popover)',
    });
    window.studies[0]!.seen.chart!.addElement('top', element);
  });
  const ends = () =>
    page.evaluate(() => {
      const [popup, box] = ['#popup', 'body > div'].map((each) =>
        document.querySelector(each)!.getBoundingClientRect(),
      );
      return [popup!.bottom, box!.bottom, popup!.height];
    });
  await nextFrame(page);
  const [bottom, end, height] = await ends();
  expect([bottom, height]).toEqual([end, 452]);
  for (const size of ['300px', '90px', '650px']) {
    await page.evaluate((size) => (window.chart.box.style.height = size), size);
    await nextFrame(page);
    const [bottom, end, height] = await ends();
    expect([bottom, height]).toEqual([end, parseInt(size) - 48]);
  }
  expect(await chartRoot(page).evaluate((each) => each.clientHeight)).toBe(602);
});
