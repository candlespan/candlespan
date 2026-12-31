// The keyboard, the magnet and a second chart, in a real browser. The rest is in test/unit/drawings/aim.test.ts.
import { expect, test } from '@playwright/test';
import { nextFrame } from './chart-setup.ts';
import { button, lines, mountDrawings, state } from './drawings-setup.ts';
import { at } from './input-setup.ts';
import { errors } from './modules-setup.ts';

test('a line with the keyboard alone, moved and taken away again', async ({ page }) => {
  await mountDrawings(page);
  await page.locator('[aria-roledescription=chart]').focus();
  await page.keyboard.press('Alt+KeyT');
  expect(await state(page)).toEqual({ tool: 'trend-line', points: 0 });
  await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Shift+ArrowUp');
  await page.keyboard.press('Enter');
  const [{ ends, selected } = { ends: [], selected: false }] = await lines(page);
  expect([ends.length, selected, await state(page)]).toEqual([2, true, { tool: null, points: 0 }]);
  expect(ends[1]![1]).toBeLessThan(ends[0]![1]!);
  await expect(page.locator('[data-part=drawings-spoken]')).toHaveText(/^Trend line added, [\d.]+ to [\d.]+$/);
  await page.keyboard.press('Shift+ArrowUp');
  expect((await lines(page))[0]!.ends[0]![1]).toBeLessThan(ends[0]![1]!);
  await page.keyboard.press('Delete');
  expect([await lines(page), await errors(page)]).toEqual([[], []]);
});

test('Alt+T and Enter while another symbol loads: no point of the one before, and the drawings go on', async ({
  page,
}) => {
  await mountDrawings(page);
  await page.evaluate(() => {
    const { chart, feed } = window.chart;
    feed.resolveSymbol = () => new Promise(() => {});
    chart.update({ symbol: 'NEXT' });
  });
  await page.locator('[aria-roledescription=chart]').focus();
  await page.keyboard.press('Alt+KeyT');
  for (const key of ['ArrowLeft', 'Enter', 'ArrowUp', 'Enter']) {
    await page.keyboard.press(key);
  }
  expect([await state(page), await errors(page)]).toEqual([{ tool: 'trend-line', points: 0 }, []]);
});

test('a screen reader hears the crosshair in the middle of a drawing', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium shows its accessibility tree');
  await mountDrawings(page);
  await page.locator('[aria-roledescription=chart]').focus();
  await page.keyboard.press('Alt+KeyT');
  const session = await page.context().newCDPSession(page);
  const texts = async () => {
    const { nodes } = await session.send('Accessibility.getFullAXTree');
    return nodes.flatMap(({ ignored, name }) => (ignored || !name ? [] : String(name.value)));
  };
  await expect.poll(texts).toContainEqual(expect.stringMatching(/^Trend line, .+, [\d.]+$/));
});

test('the magnet puts a point on the high of its bar', async ({ page }) => {
  await mountDrawings(page, {}, false, true);
  const high = await page.evaluate(() => {
    const { drawn } = (
      window.chart.chart as unknown as { picture: { drawn: import('../../src/chart/pane-frame.ts').Drawn } }
    ).picture;
    const { bars, x, y, from, to } = drawn.frames[0]!;
    const index = Math.floor((from + to) / 2);
    return { x: x(index), y: y(bars[index]!.high), price: bars[index]!.high };
  });
  await button(page).click();
  await page.mouse.move(...(await at(page, high.x, high.y - 6)));
  await page.mouse.click(...(await at(page, high.x, high.y - 6)));
  await page.mouse.click(...(await at(page, high.x + 80, 40)));
  await nextFrame(page);
  const price = await page.evaluate(() => {
    const { drawings } = window.chart.chart.modules as unknown as {
      drawings: import('../../src/drawings.ts').DrawingsApi;
    };
    return drawings.now.drawings[0]!.drawing.points[0]!.price;
  });
  expect(price).toBe(high.price);
});
