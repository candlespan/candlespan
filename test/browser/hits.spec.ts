// Something of a module that can be pressed and dragged. What ends a drag is in hits-cancel.spec.ts.
import { expect, test, type Page } from '@playwright/test';
import { colored, confirmLive, nextFrame } from './chart-setup.ts';
import { heard, heightOf, mountLine, seen, sendMenu, valueAt, view, watchMenus } from './hits-setup.ts';
import { at, drag, layout, move, PLOT, shown } from './input-setup.ts';

const cursor = (page: Page) => page.locator('[role=group]').evaluate((root) => root.style.cursor);

/** The place of the line in whole pixels, as a mouse has them. */
const lineAt = async (page: Page, value = 105, pane = 0) => Math.round(await heightOf(page, value, pane));

test('the line follows the pointer, by the way it has moved', async ({ page }) => {
  await mountLine(page, 105);
  const y = await lineAt(page);
  const [moved, released] = [await valueAt(page, (await heightOf(page, 105)) + 40), await valueAt(page, y + 43)];
  await drag(page, [300, y + 3], [320, y + 43]);
  const { value, calls } = await seen(page);
  expect(value).toBeCloseTo(moved, 2);
  expect(calls[0]).toBe(`drag ${(await valueAt(page, y + 3)).toFixed(2)}`);
  expect(calls.slice(-2)).toEqual([`move ${released.toFixed(2)}`, `release ${released.toFixed(2)}`]);
  expect(new Set((await heard(page)).slice(1, -1))).toEqual(new Set(['move']));
});

test('a release at another place than the last move keeps the value of the last move', async ({ page }) => {
  await mountLine(page, 105);
  const y = await lineAt(page);
  await move(page, 300, y);
  await page.mouse.down();
  await move(page, 300, y + 40, 4);
  const { value } = await seen(page);
  const [clientX, clientY] = await at(page, 300, y + 47);
  await page.evaluate(
    (init) => {
      const event = new PointerEvent('pointerup', {
        ...init,
        pointerId: window.pointerId,
        pointerType: 'mouse',
        bubbles: true,
      });
      window.chart.canvas('overlay').dispatchEvent(event);
    },
    { clientX, clientY },
  );
  await page.mouse.up();
  const last = `${(await valueAt(page, y + 40)).toFixed(2)}`;
  expect((await seen(page)).calls.slice(-2)).toEqual([`move ${last}`, `release ${last}`]);
  expect((await seen(page)).value).toBe(value);

  // The chart gets lower, so another value is under the pointer, which has not moved.
  await page.evaluate(() => void (window.line.seen.calls.length = 0));
  const next = await lineAt(page, value);
  await move(page, 300, next);
  await page.mouse.down();
  await move(page, 300, next - 40, 4);
  const { calls, value: read } = await seen(page);
  await page.evaluate(() => void (window.chart.box.style.height = '450px'));
  await nextFrame(page);
  await page.mouse.up();
  expect(await seen(page)).toEqual({ value: read, calls: [...calls, calls.at(-1)!.replace('move', 'release')] });
});

test('a click calls press and moves nothing', async ({ page }) => {
  await mountLine(page, 105);
  const y = await lineAt(page);
  const before = await view(page);
  await page.mouse.click(...(await at(page, 300, y + 2)));
  expect(await seen(page)).toEqual({ value: 105, calls: [`press ${(await valueAt(page, y + 2)).toFixed(2)}`] });
  expect(await view(page)).toEqual(before);
});

test('a click with Shift says so, and with Cmd', async ({ page }) => {
  await mountLine(page, 105);
  await move(page, 300, await lineAt(page));
  for (const key of ['Shift', 'Meta']) {
    await page.keyboard.down(key);
    await page.mouse.down();
    await page.mouse.up();
    await page.keyboard.up(key);
  }
  expect(await heard(page)).toEqual(['press shift', 'press ctrl']);
});

test('a mouse button that was held for 600 ms is a press, no menu', async ({ page }) => {
  await mountLine(page, 105, { menu: true });
  await move(page, 300, await lineAt(page));
  await page.mouse.down();
  await page.waitForTimeout(600);
  await page.mouse.up();
  expect(await heard(page)).toEqual(['press']);
});

test('the chart is not panned, and beside the line it is', async ({ page }) => {
  await mountLine(page, 105);
  const y = await lineAt(page);
  const before = await view(page);
  await drag(page, [300, y], [400, y + 40]);
  expect(await view(page)).toEqual(before);
  const { calls } = await seen(page);
  await drag(page, [300, y + 60], [400, y + 60]);
  expect((await view(page)).rightOffset).toBeCloseTo(before.rightOffset - 100 / 8, 6);
  expect((await seen(page)).calls).toEqual(calls);
});

test('a new high during a drag moves nothing under a still pointer', async ({ page }) => {
  await mountLine(page, 105);
  await confirmLive(page);
  const y = await lineAt(page);
  await move(page, 300, y);
  await page.mouse.down();
  await move(page, 300, y + 40, 4);
  const [before, { range }] = [await seen(page), await shown(page)];
  await page.evaluate(() => {
    const last = window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!;
    window.chart.feed.emit({ ...last, high: 200 });
  });
  expect((await shown(page)).range).toEqual(range);
  expect(await seen(page)).toEqual(before);
  await page.mouse.up();
  expect((await shown(page)).range.max).toBeGreaterThan(200);
  expect((await seen(page)).value).toBe(before.value);
});

test('wheel, arrows, plus, End and a double click on the axis do nothing during a drag', async ({ page }) => {
  await mountLine(page, 105);
  await page.evaluate(() => {
    document.body.style.height = '3000px';
    Object.assign(window, { wheels: [] });
    addEventListener('wheel', (event) =>
      (window as unknown as { wheels: boolean[] }).wheels.push(event.defaultPrevented),
    );
  });
  // Only a second tap makes a double click.
  const tapTwice = async () => {
    for (const x of [200, 260]) {
      await page.mouse.click(...(await at(page, x, 40)));
    }
  };
  // Scaled by hand and away from the newest bar, because only that can be reset.
  await drag(page, [PLOT.width + 20, 200], [PLOT.width + 20, 230]);
  await drag(page, [300, 40], [400, 40]);
  await tapTwice();
  const input = async () => {
    await page.evaluate(() => void ((window as unknown as { wheels: boolean[] }).wheels.length = 0));
    // Both in one direction: the second one must not take back what the first one did.
    await page.mouse.wheel(0, -100);
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -20);
    await page.keyboard.up('Control');
    for (const key of ['ArrowLeft', '+', 'End']) {
      await page.keyboard.press(key);
    }
    const [clientX, clientY] = await at(page, PLOT.width + 20, 100);
    await page.evaluate(
      (init) => {
        window.chart.canvas('overlay').dispatchEvent(new MouseEvent('dblclick', { ...init, bubbles: true }));
      },
      { clientX, clientY },
    );
    // Playwright does not wait for the wheel events to be handled.
    const prevented = () => page.evaluate(() => (window as unknown as { wheels: boolean[] }).wheels);
    await expect.poll(prevented).toEqual([true, true]);
    expect(await page.evaluate(() => scrollY)).toBe(0);
  };
  const y = await lineAt(page);
  await move(page, 300, y);
  // From the press on: the chart must not move away under what is about to be dragged.
  await page.mouse.down();
  const before = await view(page);
  expect(before.manualRange).not.toBeNull();
  await input();
  expect(await view(page)).toEqual(before);
  await move(page, 300, y + 40, 4);
  await input();
  expect(await view(page)).toEqual(before);
  // There the wheel scales the price.
  await move(page, PLOT.width + 20, y + 40);
  await input();
  expect(await view(page)).toEqual(before);
  await page.mouse.up();
  await tapTwice();
  await input();
  const after = await view(page);
  expect([after.manualRange, after.barWidth === before.barWidth]).toEqual([null, false]);
});

test('no crosshair during a drag, and it is back after it', async ({ page }) => {
  await mountLine(page, 105);
  const y = await lineAt(page);
  const crosshair = async () => {
    await nextFrame(page);
    return colored(page, '#0000ff', 'overlay');
  };
  await move(page, 300, y);
  await page.mouse.down();
  expect(await crosshair()).toBeGreaterThan(0);
  await move(page, 300, y + 40, 4);
  expect(await crosshair()).toBe(0);
  await page.mouse.up();
  expect(await crosshair()).toBeGreaterThan(0);
  expect((await shown(page)).crosshair).toEqual({ x: 300, y: y + 40 });
});

test('a line in the second pane, with the value of its pane', async ({ page }) => {
  await mountLine(page, 50, { own: true });
  const y = await lineAt(page, 50, 1);
  const moved = await valueAt(page, (await heightOf(page, 50, 1)) + 20, 1);
  await drag(page, [300, y], [300, y + 20]);
  expect((await seen(page)).value).toBeCloseTo(moved, 2);
  // Farther than its pane it stays at the end of the scale.
  await drag(page, [300, y + 20], [300, 100]);
  expect(await seen(page)).toMatchObject({ value: 100, calls: expect.arrayContaining(['release 100.00 edge']) });
  expect((await layout(page)).panes[1]!.range).toEqual({ min: 0, max: 100 });
});

test('the cursor: ns-resize, pointer, the one of the hit, and as before beside it', async ({ page }) => {
  await mountLine(page, 105);
  const y = await lineAt(page);
  const lines = [
    [{}, 'ns-resize'],
    [{ only: 'press' }, 'pointer'],
    [{ cursor: 'grab' }, 'grab'],
  ] as const;
  for (const [options, expected] of lines) {
    await page.evaluate((options) => {
      window.line = window.harness.grabLine(105, options);
      window.chart.chart.update({ modules: [window.line] });
    }, options);
    await nextFrame(page);
    await move(page, 300, y + 5);
    expect(await cursor(page)).toBe(expected);
    await move(page, 300, y + 8);
    expect(await cursor(page)).toBe('crosshair');
    await move(page, PLOT.width + 10, y);
    expect(await cursor(page)).toBe('ns-resize');
  }
  // During a drag it is the one of the start, also away from the line, and a chart that is moved has the usual one.
  await move(page, 300, y);
  await page.mouse.down();
  await move(page, PLOT.width + 30, 3, 4);
  await page.evaluate(() => window.chart.chart.update({ crosshair: false }));
  expect(await cursor(page)).toBe('grab');
  await page.mouse.up();
  await move(page, 300, 200);
  expect(await cursor(page)).toBe('');
});

test('input: { drag: false } leaves the line alone', async ({ page }) => {
  await mountLine(page, 105, {}, { chart: { input: { drag: false } } });
  await page.evaluate(() => {
    Object.assign(window, { prevented: [] });
    addEventListener('mousedown', (event) =>
      (window as unknown as { prevented: boolean[] }).prevented.push(event.defaultPrevented),
    );
  });
  const y = await lineAt(page);
  const before = await view(page);
  const moved = await valueAt(page, (await heightOf(page, 105)) + 40);
  // Also outside of the chart.
  await drag(page, [300, y], [900, y + 40]);
  expect((await seen(page)).value).toBeCloseTo(moved, 2);
  expect((await heard(page)).at(-1)).toBe('release');
  await drag(page, [300, y - 40], [400, y - 40]);
  expect(await view(page)).toEqual(before);
  expect(await page.evaluate(() => (window as unknown as { prevented: boolean[] }).prevented)).toEqual([true, false]);
});

test('input: false: no press, no drag, no cursor', async ({ page }) => {
  await mountLine(page, 105, {}, { chart: { input: false } });
  const y = await lineAt(page);
  await move(page, 300, y);
  expect(await cursor(page)).toBe('crosshair');
  await page.mouse.click(...(await at(page, 300, y)));
  await drag(page, [300, y], [300, y + 40]);
  expect(await seen(page)).toEqual({ value: 105, calls: [] });
});

test('a line without drag: the drag pans the chart', async ({ page }) => {
  await mountLine(page, 105, { only: 'press' });
  const y = await lineAt(page);
  await drag(page, [300, y], [400, y]);
  expect((await view(page)).rightOffset).toBeCloseTo(5 - 100 / 8, 6);
  expect(await seen(page)).toEqual({ value: 105, calls: [] });
});

test('a second drag starts where the first has left the line', async ({ page }) => {
  await mountLine(page, 105);
  const y = await lineAt(page);
  await drag(page, [300, y], [300, y + 40]);
  await drag(page, [300, y + 40], [300, y]);
  expect((await seen(page)).value).toBeCloseTo(105, 6);
  // Its old place is free.
  await drag(page, [300, y + 40], [400, y + 40]);
  expect((await view(page)).rightOffset).toBeCloseTo(5 - 100 / 8, 6);
});

for (const menu of [true, false]) {
  test(`the right button and ctrl with a click: the browser gets its event ${menu ? 'not' : 'also'} when the menu is ${menu ? '' : 'not '}taken`, async ({
    page,
  }) => {
    await mountLine(page, 105, { menu });
    const menus = await watchMenus(page);
    const y = await lineAt(page);
    const called = `menu ${(await valueAt(page, y + 5)).toFixed(2)}`;
    await page.mouse.click(...(await at(page, 300, y + 5)), { button: 'right' });
    expect([await menus(), (await seen(page)).calls]).toEqual([[menu], [called]]);

    // As on a Mac: the left button is down.
    await move(page, 300, y + 5);
    await page.mouse.down();
    await sendMenu(page, 300, y + 5, { pointerType: 'mouse', ctrlKey: true });
    await page.mouse.up();
    expect([await menus(), (await seen(page)).calls]).toEqual([[menu], [called, called]]);

    await page.mouse.click(...(await at(page, 300, y + 8)), { button: 'right' });
    // The menu key, which is about what has the focus and not about a place.
    await sendMenu(page, 300, y, { pointerType: 'mouse' });
    expect([await menus(), await heard(page)]).toEqual([
      [false, false],
      ['menu', 'menu'],
    ]);
  });
}

test('the right button during a drag: cancel "pointer", no menu', async ({ page }) => {
  await mountLine(page, 105, { menu: true });
  const menus = await watchMenus(page);
  const y = await lineAt(page);
  const rightWhileLeft = async () => {
    await page.mouse.down({ button: 'right' });
    await page.mouse.up({ button: 'right' });
    await page.mouse.up();
  };
  await move(page, 300, y);
  await page.mouse.down();
  await move(page, 300, y + 40, 3);
  await rightWhileLeft();
  const told = ['drag', 'cancel pointer'];
  expect([await menus(), (await heard(page)).filter((call) => call !== 'move')]).toEqual([[false], told]);

  // Also when it is the chart that is dragged, and the line is under the pointer.
  await move(page, 300, y + 60);
  await page.mouse.down();
  await move(page, 340, y + 60, 3);
  await nextFrame(page);
  await move(page, 340, await lineAt(page));
  await rightWhileLeft();
  expect([await menus(), (await heard(page)).filter((call) => call !== 'move')]).toEqual([[false], told]);
  // The next one is asked again.
  await page.mouse.click(...(await at(page, 340, await lineAt(page))), { button: 'right' });
  expect([await menus(), (await heard(page)).at(-1)]).toEqual([[true], 'menu']);
});

test('input: false: no menu', async ({ page }) => {
  await mountLine(page, 105, { menu: true }, { chart: { input: false } });
  const menus = await watchMenus(page);
  await page.mouse.click(...(await at(page, 300, await lineAt(page))), { button: 'right' });
  expect([await menus(), await heard(page)]).toEqual([[false], []]);
});
