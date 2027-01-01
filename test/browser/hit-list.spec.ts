// The list that asks which one is meant. What closes it is in hit-list-ends.spec.ts.
import { expect, test } from '@playwright/test';
import { nextFrame, pressAtClock } from './chart-setup.ts';
import { giveFinger } from './finger-setup.ts';
import { chartHasFocus, heardInList, items, list, mountBoth, placeOfList, waitForPicks } from './hit-list-setup.ts';
import { watchMenus } from './hits-setup.ts';
import { errors } from './modules-setup.ts';
import { at, layout, move, PLOT, shown } from './input-setup.ts';
import { tap, toucher } from './touch.ts';

test('a press between both opens the list, the front layer first, and presses none', async ({ page }) => {
  const y = await mountBoth(page);
  await page.mouse.click(...(await at(page, 300, y)));
  await expect(items(page)).toHaveText(['Stop 1', 'Line']);
  await expect(list(page).getByText('Several things here')).toBeVisible();
  await expect(items(page).first()).toBeFocused();
  expect(await heardInList(page)).toEqual([]);
  const { left, top } = await placeOfList(page);
  expect([left, Math.abs(top - y) <= 1]).toEqual([312, true]);
});

test('a pick presses that one with the point of the press, and the chart has the focus', async ({ page }) => {
  const y = await mountBoth(page);
  await page.mouse.click(...(await at(page, 300, y)));
  await waitForPicks(page);
  await items(page).nth(1).click();
  await expect(list(page)).toHaveCount(0);
  expect([await heardInList(page), await chartHasFocus(page)]).toEqual([['press line'], true]);
  expect(await page.evaluate(() => window.picks[1]!.at.y)).toBeCloseTo(y, 0);
  // With the keyboard at once, and the same thing again is no news for the one that was selected.
  await page.mouse.click(...(await at(page, 300, y)));
  await expect(items(page).first()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  expect(await heardInList(page)).toEqual(['lost line', 'press stop 1']);
});

for (const menu of [true, false]) {
  test(`by the right button: the pick is asked for its menu, ${menu ? 'and takes it' : 'and pressed if it does not take it'}`, async ({
    page,
  }) => {
    const y = await mountBoth(page, { menu });
    const menus = await watchMenus(page);
    await page.mouse.click(...(await at(page, 300, y)), { button: 'right' });
    await expect(items(page)).toHaveCount(2);
    await expect(items(page).first()).toBeFocused();
    expect([await menus(), await heardInList(page)]).toEqual([[true], []]);
    await page.keyboard.press('l');
    await page.keyboard.press('Enter');
    expect(await heardInList(page)).toEqual(menu ? ['menu line'] : ['menu line', 'press line']);
    // This one has none.
    await page.mouse.click(...(await at(page, 300, y)), { button: 'right' });
    await expect(items(page).first()).toBeFocused();
    await page.keyboard.press('Enter');
    expect(await heardInList(page)).toEqual(menu ? ['press stop 1'] : ['lost line', 'press stop 1']);
  });
}

test.describe('with a finger', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 700 } });
  const small = { options: { width: 390, height: 500 } };

  test('a tap opens it for a press, a finger that has rested for a menu. An item is 44 px high', async ({
    page,
    browserName,
  }) => {
    await giveFinger(page, browserName);
    const y = await mountBoth(page, { menu: true, ...small });
    const touch = await toucher(page, browserName);
    for (const [rest, heard] of [
      [0, ['press line']],
      [600, ['menu line']],
    ] as const) {
      if (rest) {
        await touch('start', [0, 100, y]);
        await page.waitForTimeout(rest);
        await touch('end', [0, 100, y]);
      } else {
        await tap(touch, 100, y);
      }
      await expect(items(page)).toHaveCount(2);
      expect((await items(page).first().boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await waitForPicks(page);
      await items(page).nth(1).tap();
      expect(await heardInList(page)).toEqual(heard);
    }
  });

  test('a tap that opens it under the finger picks nothing, a double tap neither', async ({ page, browserName }) => {
    await giveFinger(page, browserName);
    const y = await mountBoth(page, small);
    const touch = await toucher(page, browserName);
    // No room beside the finger, so the list lies under it.
    await page.evaluate(
      () => (window.things.line[0]!.title = 'A line with a title that takes the whole width of this chart'),
    );
    // Both taps come at once for the list, however long its frame takes. Before that frame the second one would be beside it, on the chart.
    await pressAtClock(page, await page.evaluate(() => performance.now()));
    await tap(touch, 200, y);
    // On its first item. Or on the list itself: when its frame is quick, the click that a browser makes of the tap comes down on its background.
    await expect.poll(() => list(page).evaluate((menu) => menu.contains(document.activeElement))).toBe(true);
    await tap(touch, 200, y + 40);
    await nextFrame(page);
    await expect(items(page)).toHaveCount(2);
    expect(await heardInList(page)).toEqual([]);
  });
});

test('20 things at one price in a low chart: inside, the wheel scrolls it and does not zoom, and the last one can be reached', async ({
  page,
}) => {
  const y = await mountBoth(page, { stops: 20, options: { height: 200 } });
  await page.mouse.click(...(await at(page, 300, y)));
  await expect(items(page)).toHaveCount(21);
  await nextFrame(page);
  const { top, bottom } = await placeOfList(page);
  const { panes } = await layout(page);
  expect(top).toBeGreaterThanOrEqual(5);
  expect(bottom).toBeLessThanOrEqual(panes[0]!.height - 5);
  const before = await shown(page);
  const box = (await list(page).boundingBox())!;
  await page.mouse.move(box.x + 40, box.y + 60);
  await page.mouse.wheel(0, 100);
  await expect.poll(() => list(page).evaluate(({ scrollTop }) => scrollTop)).toBeGreaterThan(0);
  expect(await shown(page)).toEqual(before);
  await page.keyboard.press('End');
  await expect(items(page).last()).toBeFocused();
  await expect(items(page).last()).toBeInViewport({ ratio: 0.9 });
});

test('beside the pointer and inside of the pane, wherever that is', async ({ page }) => {
  const y = await mountBoth(page);
  const { height } = (await layout(page)).panes[0]!;
  for (const x of [2, PLOT.width - 3]) {
    await page.mouse.click(...(await at(page, x, y)));
    await expect(items(page).first()).toBeFocused();
    const { left, right, top, bottom } = await placeOfList(page);
    expect(x < 100 ? left - x : x - right).toBeCloseTo(12, 0);
    expect([left >= 5, right <= PLOT.width - 5, top >= 5, bottom <= height - 5]).toEqual([true, true, true, true]);
    await page.keyboard.press('Escape');
  }
});

test('in the second pane, and it closes when that pane goes', async ({ page }) => {
  const y = await mountBoth(page, { own: true });
  const { top } = (await layout(page)).panes[1]!;
  await page.mouse.click(...(await at(page, 300, y)));
  await expect(items(page).first()).toBeFocused();
  expect((await placeOfList(page)).top).toBeGreaterThanOrEqual(top + 5);
  // Low, so it scrolls.
  expect((await placeOfList(page)).bottom).toBeLessThanOrEqual(PLOT.height - 5);
  await page.evaluate(() => window.chart.chart.update({ modules: [] }));
  await expect(list(page)).toHaveCount(0);
  expect(await chartHasFocus(page)).toBe(true);
});

test('a title that changes is written, and the focus stays. Else nothing is written', async ({ page }) => {
  const y = await mountBoth(page);
  await page.mouse.click(...(await at(page, 300, y)));
  await expect(items(page).first()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(items(page).nth(1)).toBeFocused();
  const writes = await page.evaluateHandle(() => {
    const seen: string[] = [];
    const list = document.querySelector('[role=menu]')!;
    new MutationObserver((all) => seen.push(...all.map(({ type }) => type))).observe(list, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
    });
    return seen;
  });
  for (let i = 0; i < 10; i++) {
    await page.evaluate(() => window.picks[0]!.at.chart!.redraw());
    await nextFrame(page);
  }
  expect(await writes.jsonValue()).toEqual([]);
  await page.evaluate(() => {
    window.things.line[0]!.title = 'Line: unknown';
    window.picks[0]!.at.chart!.redraw();
  });
  await expect(items(page)).toHaveText(['Stop 1', 'Line: unknown']);
  await expect(items(page).nth(1)).toBeFocused();
});

test('a thing that goes leaves the list, a pick at that moment presses nothing, and the last one closes it', async ({
  page,
}) => {
  const y = await mountBoth(page, { stops: 2 });
  const go = (which: 'stop' | 'line', index: number) =>
    page.evaluate(
      ({ which, index }) => {
        window.things[which][index]!.title = undefined;
        window.picks[0]!.at.chart!.redraw();
      },
      { which, index },
    );
  await page.mouse.click(...(await at(page, 300, y)));
  await expect(items(page).first()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(items(page).nth(1)).toBeFocused();
  await go('stop', 1);
  await expect(items(page)).toHaveText(['Stop 1', 'Line']);
  // The next one.
  await expect(items(page).nth(1)).toBeFocused();
  await go('stop', 0);
  await expect(items(page)).toHaveText(['Line']);
  await go('line', 0);
  await expect(list(page)).toHaveCount(0);
  expect(await chartHasFocus(page)).toBe(true);

  await page.evaluate(() => (window.things.line[0]!.title = 'Line'));
  await page.evaluate(() => (window.things.stop[0]!.title = 'Stop'));
  await page.mouse.click(...(await at(page, 300, y)));
  await expect(items(page).first()).toBeFocused();
  await page.evaluate(() => {
    window.things.stop[0]!.title = undefined;
    document.querySelector<HTMLElement>('[role=menuitem]')!.click();
  });
  expect(await heardInList(page)).toEqual([]);
});

for (const part of ['open', 'place', 'refresh'] as const) {
  test(`a list that throws in ${part}: its module is out, nothing was pressed, and the chart goes on`, async ({
    page,
  }) => {
    const y = await mountBoth(page);
    const heard = await page.evaluateHandle((part) => {
      const boom = () => {
        throw new Error('boom');
      };
      const parts = { element: document.createElement('div'), place: () => ({ x: 0, y: 0 }), refresh() {}, close() {} };
      const broken = { open: part === 'open' ? boom : () => ({ ...parts, [part]: boom }) };
      const stop = window.harness.pickable(window.things.stop, { order: 'front', list: broken });
      window.chart.chart.update({ modules: [stop, window.picks[1]!] });
      return stop.seen;
    }, part);
    await nextFrame(page);
    await page.mouse.click(...(await at(page, 300, y)));
    await nextFrame(page);
    expect([await heard.jsonValue(), await heardInList(page), await errors(page)]).toEqual([
      [],
      [],
      ['module-failed Module "pickable" failed: boom'],
    ]);
    expect(await page.locator('[data-part=elements]').count()).toBe(0);
    // The line is alone now.
    await page.mouse.click(...(await at(page, 300, y)));
    expect(await heardInList(page)).toEqual(['press line']);
  });
}

test('in Polish, also while it is open', async ({ page }) => {
  const y = await mountBoth(page);
  await page.mouse.click(...(await at(page, 300, y)));
  await expect(items(page)).toHaveCount(2);
  await page.evaluate(() => {
    const { harness, chart } = window;
    // Behind the English one of the list, so it counts.
    chart.chart.update({ modules: [...window.picks, harness.language(harness.pl)] });
  });
  await expect(list(page).getByText('Kilka rzeczy w tym miejscu')).toBeVisible();
  await expect(list(page)).toHaveAccessibleName('Kilka rzeczy w tym miejscu');
});

test('the mouse on the list is not on the chart: no line is under it, and the crosshair stays', async ({ page }) => {
  const y = await mountBoth(page);
  await page.mouse.click(...(await at(page, 300, y)));
  await expect(items(page).first()).toBeFocused();
  const { crosshair } = await shown(page);
  await move(page, 330, y + 20);
  expect((await shown(page)).crosshair).toEqual(crosshair);
  await expect(items(page)).toHaveCount(2);
});
