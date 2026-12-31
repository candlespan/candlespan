// One selected thing per chart, and the keys of modules. The rules themselves are unit tests.
import { expect, test, type Page } from '@playwright/test';
import { nextFrame } from './chart-setup.ts';
import { heightOf } from './hits-setup.ts';
import { drag, layout, move, PLOT, ready, shown, wheel } from './input-setup.ts';
import { tap, toucher } from './touch.ts';

declare global {
  interface Window {
    heardOfPicks(): string[]; // by both modules together, since the last call
    pageKeys: string[]; // what reaches the page
  }
}

/** Two modules with a line each, `a` at 105 and `b` at 103, and the keys that they take. The page listens too. */
async function mountPicks(page: Page, keys: string[] = []): Promise<void> {
  await ready(page);
  await page.evaluate((keys) => {
    const { pickable } = window.harness;
    const heard: string[] = [];
    const modules = [pickable([{ name: 'a', value: 105 }], { keys }), pickable([{ name: 'b', value: 103 }])];
    for (const { seen } of modules) {
      seen.push = (...told) => heard.push(...told);
    }
    window.heardOfPicks = () => heard.splice(0);
    window.pageKeys = [];
    document.addEventListener('keydown', ({ key }) => window.pageKeys.push(key));
    // With a pane below the main one.
    window.chart.chart.update({ modules: [...modules, window.harness.study('own', { own: true })] });
  }, keys);
  await nextFrame(page);
}

const heard = (page: Page) => page.evaluate(() => window.heardOfPicks());
const pageKeys = (page: Page) => page.evaluate(() => window.pageKeys.splice(0));

async function click(page: Page, x: number, y: number, button: 'left' | 'right' = 'left'): Promise<void> {
  await move(page, x, y);
  await page.mouse.down({ button });
  await page.mouse.up({ button });
}

/** The height of a place with nothing, also for a finger. */
const free = async (page: Page) => (await heightOf(page, 105)) - 40;

/** On the line of `a`. */
async function pick(page: Page): Promise<void> {
  await click(page, 300, await heightOf(page, 105));
  expect(await heard(page)).toEqual(['press a']);
}

test('a click on one, then on the other: one is selected', async ({ page }) => {
  await mountPicks(page);
  await pick(page);
  await click(page, 300, await heightOf(page, 103));
  expect(await heard(page)).toEqual(['lost a', 'press b']);
});

test('a click beside both ends it, in the other pane too', async ({ page }) => {
  await mountPicks(page);
  const { panes } = await layout(page);
  for (const y of [await free(page), panes[1]!.top + 20]) {
    await pick(page);
    await click(page, 500, y);
    expect(await heard(page)).toEqual(['lost a']);
    await click(page, 500, y);
    expect(await heard(page)).toEqual([]);
  }
});

test('a drag, the wheel, the right button and a click on an axis or on a button in the chart end nothing', async ({
  page,
}) => {
  await mountPicks(page);
  await pick(page);
  await drag(page, [500, 300], [460, 300]);
  await wheel(page, 500, 300, 0, 100);
  await page.evaluate(() => addEventListener('contextmenu', (event) => event.preventDefault()));
  await click(page, 500, await free(page), 'right');
  await click(page, PLOT.width + 20, 200);
  await click(page, 300, PLOT.height + 10);
  await page.evaluate(() => {
    const button = Object.assign(document.createElement('button'), { textContent: 'Own' });
    window.chart.box.querySelector('[role=group]')!.append(button);
    Object.assign(button.style, { position: 'absolute', left: '500px', top: '300px' });
  });
  await page.getByRole('button', { name: 'Own' }).click();
  expect(await heard(page)).toEqual([]);
});

test.describe('with a finger', () => {
  test.use({ hasTouch: true });

  test('a tap beside both ends it and toggles the crosshair', async ({ page, browserName }) => {
    await mountPicks(page);
    const touch = await toucher(page, browserName);
    await tap(touch, 300, Math.round(await heightOf(page, 105)));
    expect([await heard(page), (await shown(page)).crosshair]).toEqual([['press a'], null]);
    await tap(touch, 500, Math.round(await free(page)));
    expect(await heard(page)).toEqual(['lost a']);
    expect((await shown(page)).crosshair).not.toBeNull();
  });
});

test('Escape: the selection, then the crosshair, and the page hears the second one', async ({ page }) => {
  await mountPicks(page);
  await pick(page);
  await page.keyboard.press('Escape');
  expect(await heard(page)).toEqual(['key Escape', 'key Escape', 'lost a']);
  expect([(await shown(page)).crosshair === null, await pageKeys(page)]).toEqual([false, []]);
  await page.keyboard.press('Escape');
  expect([(await shown(page)).crosshair, await pageKeys(page)]).toEqual([null, ['Escape']]);
});

test('a key that a module takes does not move the chart, and the page does not hear it', async ({ page }) => {
  await mountPicks(page, ['ArrowLeft']);
  await click(page, 500, await free(page));
  const { rightOffset } = await shown(page);
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Control+ArrowLeft');
  expect(await heard(page)).toEqual([
    'key ArrowLeft',
    'key ArrowLeft',
    'key Control+Control',
    'key Control+Control',
    'key Control+ArrowLeft',
    'key Control+ArrowLeft',
  ]);
  expect([(await shown(page)).rightOffset, await pageKeys(page)]).toEqual([rightOffset, ['Control']]);
  await page.keyboard.press('ArrowRight');
  expect((await shown(page)).rightOffset).toBeGreaterThan(rightOffset);
  expect(await pageKeys(page)).toEqual(['ArrowRight']);
});

test('with the focus in a button of the chart no module is asked', async ({ page }) => {
  await mountPicks(page, ['a']);
  await page.evaluate(() => window.chart.box.querySelector('[role=group]')!.append(document.createElement('button')));
  await page.locator('[role=group] > button').last().focus();
  await page.keyboard.press('a');
  expect([await heard(page), await pageKeys(page)]).toEqual([[], ['a']]);
});

test('keyboard: false asks nobody, and a click still ends the selection. input: false neither', async ({ page }) => {
  await mountPicks(page, ['a']);
  await page.evaluate(() => window.chart.chart.update({ input: { keyboard: false } }));
  await pick(page);
  await page.keyboard.press('a');
  await page.keyboard.press('Escape');
  expect(await heard(page)).toEqual([]);
  await click(page, 500, await free(page));
  expect(await heard(page)).toEqual(['lost a']);
  await pick(page);
  await page.evaluate(() => window.chart.chart.update({ input: false }));
  await click(page, 500, await free(page));
  await page.locator('[aria-roledescription]').focus();
  await page.keyboard.press('a');
  expect(await heard(page)).toEqual([]);
});
