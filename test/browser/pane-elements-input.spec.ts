// What a mouse, a finger and the keyboard do on an element that stands at a value.
import { expect, test, type Page } from '@playwright/test';
import { control, nextFrame } from './chart-setup.ts';
import { heard, watchMenus } from './hits-setup.ts';
import { drag, layout, move, shown, wheel } from './input-setup.ts';
import { mountPinned, pin } from './pinned-setup.ts';
import { toucher } from './touch.ts';

const go = (page: Page) => page.getByRole('button', { name: 'Go' });
const field = (page: Page) => page.getByRole('spinbutton');
const pressed = (page: Page) => page.evaluate(() => window.pins[0]!.seen.pressed);
const tabKey = (browserName: string) => (browserName === 'webkit' ? 'Alt+Tab' : 'Tab');

/** The middle of an element in the chart. */
async function middle(page: Page, part = go(page)): Promise<[number, number]> {
  const [box, chart] = [(await part.boundingBox())!, (await page.locator('[aria-roledescription]').boundingBox())!];
  return [box.x - chart.x + box.width / 2, box.y - chart.y + box.height / 2];
}

/** Where the text of the element is. */
async function text(page: Page): Promise<[number, number]> {
  const { left, top } = await pin(page);
  return [left + 12, top + 10];
}

/** A chart with an element that has a button and a field, at a place that a pan does not change. */
async function mountControls(page: Page): Promise<void> {
  await mountPinned(page, [{ value: 105, controls: true }]);
  await page.evaluate(() => (window.pins[0]!.seen.place = () => ({ x: 300, y: 200 })));
  await control(page, 'setCrosshair', null);
}

test('with the mouse: a press on its text pans the chart, one on its button and its field does not', async ({
  page,
}) => {
  await mountControls(page);
  const before = await shown(page);
  for (const from of [await middle(page), await middle(page, field(page))]) {
    await drag(page, from, [from[0] + 80, from[1]]);
  }
  expect((await shown(page)).rightOffset).toBe(before.rightOffset);
  const from = await text(page);
  await drag(page, from, [from[0] + 80, from[1]]);
  expect((await shown(page)).rightOffset).toBeCloseTo(before.rightOffset - 80 / 8, 6);
  expect(await page.evaluate(() => String(getSelection()))).toBe('');
  await go(page).click();
  expect(await pressed(page)).toBe(1);
});

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true });

  test('a press on its text pans the chart, one on its button does not', async ({ page, browserName }) => {
    await mountControls(page);
    const touch = await toucher(page, browserName);
    const swipe = async ([x, y]: [number, number]) => {
      await touch('start', [0, x, y]);
      for (const dx of [20, 50, 80]) {
        await touch('move', [0, x + dx, y]);
      }
      await touch('end', [0, x + 80, y]);
      return (await shown(page)).rightOffset;
    };
    // Synthetic PointerEvents make no click.
    const presses = browserName === 'chromium' ? 1 : 0;
    // Before the swipes: Chromium takes a tap soon after a quick swipe as the end of its fling, and makes no click of it.
    if (presses) {
      await go(page).tap();
    }
    expect(await pressed(page)).toBe(presses);
    const { rightOffset } = await shown(page);
    expect(await swipe(await middle(page))).toBe(rightOffset);
    expect(await swipe(await text(page))).toBeLessThan(rightOffset - 5);
    expect(await pressed(page)).toBe(presses);
  });
});

test('the wheel over it zooms, and the field does not change its number', async ({ page }) => {
  await mountControls(page);
  for (const place of [await text(page), await middle(page, field(page))]) {
    await field(page).focus();
    const { barWidth } = await shown(page);
    await wheel(page, ...place, 0, -100);
    expect((await shown(page)).barWidth).toBeGreaterThan(barWidth);
    await expect(field(page)).toHaveValue('5');
  }
});

test('the crosshair stands still over the button, so one that moves with it does not run away', async ({ page }) => {
  await mountControls(page);
  await page.evaluate(
    () => (window.pins[0]!.seen.place = (_frame, crosshair) => crosshair && { x: 300, y: crosshair.y - 10 }),
  );
  await move(page, 200, 180);
  await nextFrame(page);
  // Over the text it follows.
  await move(page, 310, 200, 4);
  await nextFrame(page);
  const [x, y] = await middle(page);
  expect(y).toBeCloseTo(200, 0);
  await move(page, x, y, 4);
  const before = { crosshair: (await shown(page)).crosshair!.y, top: (await pin(page)).top };
  for (const dy of [2, 4, 6]) {
    await move(page, x + dy, y + dy);
    expect({ crosshair: (await shown(page)).crosshair!.y, top: (await pin(page)).top }).toEqual(before);
  }
  await page.mouse.down();
  await page.mouse.up();
  expect(await pressed(page)).toBe(1);
});

test('a button in an open shadow root is one, and a div that calls itself one is not', async ({ page }) => {
  await mountControls(page);
  await page.evaluate(() => {
    const element = window.pins[0]!.seen.element!;
    const host = document.createElement('span');
    host.attachShadow({ mode: 'open' }).innerHTML = '<button type="button"><b>Inner</b></button><i>text</i>';
    const div = Object.assign(document.createElement('div'), { textContent: 'Outer' });
    div.setAttribute('role', 'button');
    element.append(host, div);
  });
  const { rightOffset } = await shown(page);
  const pull = async (name: string) => {
    const from = await middle(page, page.getByText(name, { exact: true }));
    await drag(page, from, [from[0] + 40, from[1]]);
    return (await shown(page)).rightOffset;
  };
  expect(await pull('Inner')).toBe(rightOffset);
  expect(await pull('text')).toBeCloseTo(rightOffset - 5, 6);
  expect(await pull('Outer')).toBeCloseTo(rightOffset - 10, 6);
});

test('two quick presses on a button over the price axis do not reset the prices', async ({ page }) => {
  await mountControls(page);
  const { width } = await layout(page);
  await control(page, 'scalePrice', 1.5);
  const { manual } = await shown(page);
  await page.mouse.click(200, 300, { clickCount: 2 }); // taps on the chart
  await page.evaluate((x) => (window.pins[0]!.seen.place = () => ({ x, y: 100 })), width - 50);
  await control(page, 'setCrosshair', null);
  const [x] = await middle(page);
  expect(x).toBeGreaterThan(width);
  await go(page).dblclick();
  expect(await pressed(page)).toBe(2);
  expect((await shown(page)).manual).toEqual(manual);
});

test('Tab goes from the chart to the elements of the main pane, those of the pane below and the legend', async ({
  page,
  browserName,
}) => {
  await mountPinned(page, []);
  await page.evaluate(() => {
    const { pinned, study } = window.harness;
    window.pins = [pinned(50, { own: true, controls: true }), pinned(105, { controls: true })];
    const row = study('SMA', { own: true, actions: [{ icon: 'settings', label: 'Settings', run() {} }] });
    window.chart.chart.update({ modules: [row, ...window.pins] });
  });
  await nextFrame(page);
  await page.locator('[aria-roledescription]').focus();
  const names: string[] = [];
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press(tabKey(browserName));
    names.push(
      await page.evaluate(() => {
        const active = document.activeElement as HTMLElement;
        const of = window.pins.find(({ seen }) => seen.element!.contains(active));
        return `${active.title || active.textContent || active.tagName}${of ? ` of ${of.name}` : ''}`;
      }),
    );
  }
  expect(names).toEqual([
    'Go of pinned 105',
    'INPUT of pinned 105',
    'Go of pinned 50',
    'INPUT of pinned 50',
    'Settings',
  ]);
});

test('a screen reader finds it when it is shown, and not when it is hidden', async ({ page }) => {
  await mountControls(page);
  await expect(go(page)).toHaveCount(1);
  await page.evaluate(() => (window.pins[0]!.seen.place = () => null));
  await control(page, 'setCrosshair', { x: 200, y: 100 });
  await expect(go(page)).toHaveCount(0);
});

test('arrows and plus in the field do not move the chart', async ({ page }) => {
  await mountControls(page);
  await field(page).focus();
  const before = await shown(page);
  for (const key of ['ArrowLeft', 'ArrowRight', 'End', '+', '=', '-']) {
    await page.keyboard.press(key);
  }
  await page.keyboard.press('ArrowUp');
  const after = await shown(page);
  expect([after.barWidth, after.rightOffset, after.crosshair]).toEqual([
    before.barWidth,
    before.rightOffset,
    before.crosshair,
  ]);
  await expect(field(page)).toBeFocused();
});

test('the cursor of the chart is seen over its text', async ({ page }) => {
  await mountControls(page);
  await move(page, ...(await text(page)));
  await nextFrame(page);
  expect(await page.evaluate(() => getComputedStyle(window.pins[0]!.seen.element!).cursor)).toBe('crosshair');
});

test('a line is grabbed at its label', async ({ page }) => {
  await mountControls(page);
  await page.evaluate(() => {
    const [label] = window.pins;
    label!.seen.place = ({ y }) => ({ x: 300, y: y(window.line.seen.value) - 10 });
    window.line = window.harness.grabLine(105, { menu: true });
    window.chart.chart.update({ modules: [window.line, label!] });
  });
  await nextFrame(page);
  const { rightOffset } = await shown(page);
  const [x, y] = await text(page);
  await drag(page, [x, y], [x + 40, y + 40]);
  await nextFrame(page);
  expect((await heard(page)).filter((call) => call !== 'move')).toEqual(['drag', 'release']);
  expect((await text(page))[1]).toBeCloseTo(y + 40, 0);
  expect((await shown(page)).rightOffset).toBe(rightOffset);

  // The right button is for the line too, but not on a button of the label.
  await page.evaluate(() => void (window.line.seen.calls.length = 0));
  const menus = await watchMenus(page);
  await page.getByText('Buy 105').click({ button: 'right', position: { x: 12, y: 10 } });
  await go(page).click({ button: 'right' });
  expect([await menus(), await heard(page)]).toEqual([[true, false], ['menu']]);
});
