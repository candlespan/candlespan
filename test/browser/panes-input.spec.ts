import { expect, test } from '@playwright/test';
import { control, nextFrame } from './chart-setup.ts';
import { at, drag, layout, move, ready, shown, wheel } from './input-setup.ts';
import { tap, toucher } from './touch.ts';

test('dragging in an extra pane pans in time only, dragging its axis does nothing', async ({ page }) => {
  await ready(page, { extraPanes: 1 });
  const { width, panes } = await layout(page);
  const y = panes[1]!.top + 20;
  // Scaled by hand, because only such a range could move.
  await drag(page, [width + 20, 100], [width + 20, 130]);
  const before = await shown(page);
  expect(before.manual).not.toBeNull();

  await drag(page, [300, y], [360, y - 150]);
  const panned = await shown(page);
  expect(panned.rightOffset).toBeCloseTo(before.rightOffset - 60 / 8, 6);
  expect(panned.manual).toEqual(before.manual);

  await drag(page, [width + 20, y], [width - 100, y + 60]);
  await page.mouse.dblclick(...(await at(page, width + 20, y)));
  const after = await shown(page);
  expect({ ...after, crosshair: null }).toEqual({ ...panned, crosshair: null });

  const cursor = async (x: number, y: number) => {
    await move(page, x, y);
    return page.locator('[role=group]').evaluate((root) => root.style.cursor);
  };
  expect(await cursor(300, y)).toBe('crosshair');
  expect(await cursor(width + 20, y)).toBe('');
  expect(await cursor(width + 20, 100)).toBe('ns-resize');
  expect(await cursor(300, 480)).toBe('');
});

test('dragging in the main pane still moves a hand-scaled range', async ({ page }) => {
  await ready(page, { extraPanes: 1 });
  const { width, panes } = await layout(page);
  await drag(page, [width + 20, 100], [width + 20, 130]);
  const { min, max } = (await shown(page)).manual!;
  await drag(page, [300, 100], [300, 150]);
  const { manual } = await shown(page);
  const shift = (50 / panes[0]!.height) * (max - min);
  expect(manual!.min).toBeCloseTo(min + shift, 6);
  expect(manual!.max).toBeCloseTo(max + shift, 6);
});

test.describe('zoom', () => {
  test.use({ hasTouch: true });

  test('wheel and pinch over an extra pane zoom all panes', async ({ page, browserName }) => {
    await ready(page);
    await page.evaluate(() => {
      const widths: number[] = [];
      Object.assign(window, { widths });
      const panes = [0, 1, 2].map((pane) => ({
        layers: [{ draw: (_: unknown, frame: { barWidth: number }) => void (widths[pane] = frame.barWidth) }],
      }));
      window.harness.setPanes(window.chart.chart, panes);
    });
    await nextFrame(page);
    const widths = () => page.evaluate(() => (window as unknown as { widths: number[] }).widths);
    const { panes } = await layout(page);
    const y = panes[1]!.top + 20;
    await wheel(page, 300, y, 0, -100);
    const zoomed = await shown(page);
    expect(zoomed.barWidth).toBeGreaterThan(8.5);
    expect(await widths()).toEqual(Array(3).fill(zoomed.barWidth));

    // Two fingers that also move down: the prices, scaled by hand, stay where they are.
    await control(page, 'scalePrice', 1.5);
    const { manual } = await shown(page);
    const touch = await toucher(page, browserName);
    await touch('start', [0, 300, y]);
    await touch('start', [1, 400, y]);
    await touch('move', [0, 250, y + 10]);
    await touch('move', [1, 450, y + 10]);
    await touch('end', [1, 450, y + 10]);
    await touch('end', [0, 250, y + 10]);
    const pinched = await shown(page);
    expect(pinched.barWidth / zoomed.barWidth).toBeCloseTo(2, 1);
    expect(await widths()).toEqual(Array(3).fill(pinched.barWidth));
    expect(pinched.manual).toEqual(manual);
  });

  // The first finger to go down is the one that leaves, so the other one decides.
  for (const [name, first, second] of [
    ['an extra pane', 0, 1],
    ['the main pane', 1, 0],
  ] as const) {
    test(`the finger that a pinch leaves in ${name} pans as if it had started there`, async ({ page, browserName }) => {
      await ready(page, { extraPanes: 1 });
      await control(page, 'scalePrice', 1.5);
      const { panes } = await layout(page);
      const [from, to] = [panes[first]!.top + 40, panes[second]!.top + 40];
      const touch = await toucher(page, browserName);
      await touch('start', [0, 300, from]);
      await touch('start', [1, 400, to]);
      await touch('end', [0, 300, from]);
      const before = await shown(page);
      await touch('move', [1, 420, to + 10]);
      await touch('move', [1, 460, to + 20]);
      const after = await shown(page);
      await touch('end', [1, 460, to + 20]);
      expect(after.rightOffset).toBeCloseTo(before.rightOffset - 60 / 8, 1);
      if (second) {
        expect(after.manual).toEqual(before.manual);
      } else {
        expect(after.manual!.max).toBeGreaterThan(before.manual!.max);
      }
    });
  }

  test('a tap in an extra pane shows the crosshair', async ({ page, browserName }) => {
    await ready(page, { extraPanes: 1 });
    const { panes } = await layout(page);
    const touch = await toucher(page, browserName);
    await tap(touch, 300, panes[1]!.top + 20);
    expect((await shown(page)).crosshair).not.toBeNull();
  });
});
