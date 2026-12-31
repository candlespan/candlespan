// How far a user can zoom and pan, and which input a chart leaves to the page around it.
import { expect, test, type Page } from '@playwright/test';
import type { ChartOptions } from '../../src/types.ts';
import { control, nextFrame } from './chart-setup.ts';
import { at, drag, indexAt, move, PLOT, ready, shown } from './input-setup.ts';
import { rows } from './modules-setup.ts';
import { tap, toucher } from './touch.ts';

test.use({ hasTouch: true });

const AXIS = PLOT.width + 20;
const root = (page: Page) => page.locator('[role=group]');
const update = async (page: Page, changes: Partial<ChartOptions>) => {
  await page.evaluate((changes) => window.chart.chart.update(changes), changes);
  await nextFrame(page);
};

/** Synthetic, because an unprevented ctrl+wheel zooms the whole page. Returns whether all were kept from the page. */
async function turn(page: Page, x: number, init: WheelEventInit, times = 1): Promise<boolean> {
  const [clientX, clientY] = await at(page, x, 200);
  const prevented = await page.evaluate(
    ({ init, times }) => {
      const turnOnce = () => {
        const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, ...(init as WheelEventInit) });
        return !window.chart.canvas('overlay').dispatchEvent(event);
      };
      return Array.from({ length: times }, turnOnce).every(Boolean);
    },
    { init: { clientX, clientY, ...init } as object, times },
  );
  await nextFrame(page);
  return prevented;
}

async function press(page: Page, key: string, times = 1): Promise<void> {
  for (let i = 0; i < times; i++) {
    await page.keyboard.press(key);
  }
}

test('view: barWidth applies at once, limits hold for wheel, pinch and keys, rightBars for End and for a new symbol', async ({
  page,
  browserName,
}) => {
  await ready(page, { chart: { view: { barWidth: 10, minBarWidth: 4, maxBarWidth: 12 } } });
  const width = async () => (await shown(page)).barWidth;
  expect(await width()).toBe(10);
  await root(page).focus();
  const touch = await toucher(page, browserName);
  const pinch = async (from: number, to: number) => {
    await touch('start', [0, 400 - from, 200]);
    await touch('start', [1, 400 + from, 200]);
    await touch('move', [0, 400 - to, 200]);
    await touch('move', [1, 400 + to, 200]);
    await touch('end', [1, 400 + to, 200]);
    await touch('end', [0, 400 - to, 200]);
  };
  const zooms: Record<string, (closer: boolean) => Promise<unknown>> = {
    wheel: (closer) => turn(page, 300, { deltaY: closer ? -500 : 500 }, 20),
    trackpad: (closer) => turn(page, 300, { deltaY: closer ? -50 : 50, ctrlKey: true }, 20),
    keys: (closer) => press(page, closer ? '+' : '-', 12),
    pinch: (closer) => (closer ? pinch(50, 300) : pinch(300, 50)),
  };
  for (const [name, zoom] of Object.entries(zooms)) {
    await zoom(true);
    expect(await width(), name).toBe(12);
    await zoom(false);
    expect(await width(), name).toBe(4);
  }

  await update(page, { view: { barWidth: 20 } });
  expect(await width()).toBe(20);
  // Another limit moves only what is outside of it.
  await update(page, { view: { barWidth: 20, maxBarWidth: 60 } });
  expect(await width()).toBe(20);
  await press(page, '-', 4);
  const zoomed = await width();
  expect(zoomed).toBeLessThan(10);
  await update(page, { view: { barWidth: 20, minBarWidth: 1 } });
  expect(await width()).toBe(zoomed);
  await update(page, { view: { minBarWidth: 15, barWidth: 20 } });
  expect(await width()).toBe(15);

  const offset = async () => (await shown(page)).rightOffset;
  await drag(page, [300, 200], [500, 200]);
  const dragged = await offset();
  await update(page, { view: { rightBars: 12 } });
  expect(await offset()).toBe(dragged);
  await press(page, 'End');
  expect(await offset()).toBe(12);
  await drag(page, [300, 200], [500, 200]);
  expect(await offset()).toBeLessThan(12);
  await page.evaluate(() => {
    window.chart.feed.pages = [window.harness.generateBars(120, { step: 86_400_000 })];
    window.chart.chart.update({ symbol: 'MSFT' });
  });
  await expect(page.locator('[data-part=legend]')).toContainText('C');
  expect(await offset()).toBe(12);
});

/** Everything a user can do, and which kinds of input have to be on for it. */
const GESTURES = {
  drag: ['drag'],
  wheel: ['wheel'],
  trackpad: ['pinch'],
  arrow: ['keyboard'],
  plus: ['keyboard'],
  axisDrag: ['priceAxis'],
  axisWheel: ['wheel', 'priceAxis'],
  axisReset: ['priceAxis'],
} as const;

for (const off of ['nothing', 'drag', 'wheel', 'pinch', 'keyboard', 'priceAxis', 'everything'] as const) {
  test(`input: with ${off} off that does nothing and stays with the page, and the others go on`, async ({ page }) => {
    const input = off === 'nothing' ? undefined : off === 'everything' ? false : { [off]: false };
    await ready(page, { chart: { input } });
    // Whether the last event of a kind that reached the page had its default prevented.
    await page.evaluate(() => {
      const seen: Record<string, boolean> = {};
      Object.assign(window, { seen });
      for (const type of ['mousedown', 'keydown']) {
        document.addEventListener(type, (event) => (seen[type] = event.defaultPrevented));
      }
    });
    const seen = (type: string) =>
      page.evaluate((type) => (window as unknown as { seen: Record<string, boolean> }).seen[type], type);
    const gestures: Record<keyof typeof GESTURES, () => Promise<unknown>> = {
      drag: async () => (await drag(page, [300, 200], [400, 200]), seen('mousedown')),
      wheel: () => turn(page, 300, { deltaY: -100 }),
      trackpad: () => turn(page, 300, { deltaY: -10, ctrlKey: true }),
      arrow: async () => (await press(page, 'ArrowLeft'), seen('keydown')),
      plus: async () => (await press(page, '+'), seen('keydown')),
      axisDrag: async () => (await drag(page, [AXIS, 200], [AXIS, 260]), seen('mousedown')),
      axisWheel: () => turn(page, AXIS, { deltaY: 100 }),
      axisReset: async () => {
        await control(page, 'scalePrice', 2);
        const { manual } = await shown(page);
        await page.mouse.dblclick(...(await at(page, AXIS, 200)));
        const after = (await shown(page)).manual;
        // Back to what it was before the gesture, so that a change is one of the double-click.
        if (after) {
          await control(page, 'resetPrice');
        }
        expect(after === null || JSON.stringify(after) === JSON.stringify(manual)).toBe(true);
        return after === null;
      },
    };
    const state = async () => {
      const { barWidth, rightOffset, manual } = await shown(page);
      return JSON.stringify([barWidth, rightOffset, manual]);
    };
    // The press gives the focus also to a chart that cannot be dragged.
    await page.mouse.click(...(await at(page, 300, 200)));
    await expect(root(page)).toBeFocused();
    for (const [name, needed] of Object.entries(GESTURES)) {
      const works = off === 'nothing' || (off !== 'everything' && !(needed as readonly string[]).includes(off));
      await control(page, 'resetPrice');
      const before = await state();
      expect(await gestures[name as keyof typeof GESTURES](), `${name} is kept from the page`).toBe(works);
      if (name !== 'axisReset') {
        expect((await state()) !== before, `${name} changes the view`).toBe(works);
      }
    }
    await move(page, 310, 210);
    expect((await shown(page)).crosshair).toEqual({ x: 310, y: 210 });
    expect(await root(page).evaluate((root) => root.style.cursor)).toBe('crosshair');
    await move(page, AXIS, 210);
    const scales = off !== 'priceAxis' && off !== 'everything';
    expect(await root(page).evaluate((root) => root.style.cursor)).toBe(scales ? 'ns-resize' : '');
  });
}

test('with wheel: false the page scrolls, and with priceAxis: false it does over the axis', async ({ page }) => {
  await ready(page, { chart: { input: { wheel: false } } });
  await page.evaluate(() => (document.body.style.height = '3000px'));
  const scrolls = async (x: number) => {
    await page.evaluate(() => scrollTo(0, 0));
    await move(page, x, 200);
    await page.mouse.wheel(0, 100);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(50);
    const { barWidth, manual } = await shown(page);
    expect([barWidth, manual]).toEqual([8, null]);
  };
  await scrolls(300);
  await scrolls(AXIS);
  await update(page, { input: { priceAxis: false } });
  await scrolls(AXIS);
  await update(page, { input: false });
  await scrolls(300);
});

test('touch: what is off belongs to the browser, and the other fingers go on', async ({ page, browserName }) => {
  await ready(page);
  const action = () => root(page).evaluate((root) => getComputedStyle(root).touchAction);
  const touch = await toucher(page, browserName);
  const swipe = async () => {
    await touch('start', [0, 300, 200]);
    for (const x of [320, 360, 400]) {
      await touch('move', [0, x, 200]);
    }
    await touch('end', [0, 400, 200]);
  };
  const pinch = async () => {
    await touch('start', [0, 300, 200]);
    await touch('start', [1, 400, 200]);
    await touch('move', [1, 500, 200]);
    await touch('end', [1, 500, 200]);
    await touch('end', [0, 300, 200]);
  };
  const changes = async (gesture: () => Promise<void>) => {
    await control(page, 'toLatest');
    const before = await shown(page);
    await gesture();
    const after = await shown(page);
    return { pans: after.rightOffset !== before.rightOffset, zooms: after.barWidth !== before.barWidth };
  };
  const both = { pans: true, zooms: true };
  const none = { pans: false, zooms: false };

  expect(await action()).toBe('pan-y');
  expect(await changes(pinch)).toEqual(both);

  await update(page, { input: { pinch: false } });
  expect(await action()).toBe('pan-y pinch-zoom');
  expect((await changes(swipe)).pans).toBe(true);
  expect((await changes(pinch)).zooms).toBe(false);

  await update(page, { input: { drag: false } });
  expect(await action()).toBe('pan-x pan-y');
  expect(await changes(swipe)).toEqual(none);
  expect((await changes(pinch)).zooms).toBe(true);
  // The bar between the fingers stays there, and neither do the prices move.
  await control(page, 'toLatest');
  await control(page, 'scalePrice', 2);
  const before = await shown(page);
  await touch('start', [0, 300, 200]);
  await touch('start', [1, 400, 200]);
  await touch('move', [1, 480, 260]);
  await touch('end', [1, 480, 260]);
  await touch('end', [0, 300, 200]);
  const after = await shown(page);
  expect(after.barWidth).toBeGreaterThan(before.barWidth);
  expect(indexAt(after, 390)).toBeCloseTo(indexAt(before, 390), 6);
  expect(after.manual).toEqual(before.manual);

  await update(page, { input: false });
  expect(await action()).toBe('auto');
  expect(await changes(swipe)).toEqual(none);
  expect(await changes(pinch)).toEqual(none);
  // Looking at a price is no input.
  await tap(touch, 300, 200);
  expect((await shown(page)).crosshair).not.toBeNull();
});

for (const { off, from, to } of [
  { off: 'priceAxis', from: [AXIS, 300], to: [AXIS, 100] },
  { off: 'drag', from: [600, 200], to: [400, 200] },
] as const) {
  test(`with ${off}: false a swipe scrolls the page there`, async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'synthetic PointerEvents scroll nothing');
    await ready(page, { chart: { input: { [off]: false } } });
    await page.evaluate(() => void Object.assign(document.body.style, { width: '3000px', height: '3000px' }));
    await nextFrame(page);
    const touch = await toucher(page, browserName);
    await touch('start', [0, ...from]);
    for (let i = 1; i <= 10; i++) {
      await touch('move', [0, from[0] + ((to[0] - from[0]) * i) / 10, from[1] + ((to[1] - from[1]) * i) / 10]);
    }
    await touch('end', [0, ...to]);
    await expect.poll(() => page.evaluate(() => scrollX + scrollY)).toBeGreaterThan(50);
    const { rightOffset, manual } = await shown(page);
    expect([rightOffset, manual]).toEqual([5, null]);
  });
}

test('a press on a chart that is not dragged does not hold the pointer', async ({ page }) => {
  await ready(page, { chart: { input: { drag: false } } });
  const target = () =>
    page.evaluate(
      () =>
        new Promise<boolean>((resolve) => {
          const seen = (event: PointerEvent) => resolve(window.chart.box.contains(event.target as Node));
          document.addEventListener('pointerup', seen, { once: true });
        }),
    );
  const press = async (x: number) => {
    await move(page, x, 200);
    await page.mouse.down();
    await move(page, 900, 200, 3);
    const inside = target();
    await nextFrame(page);
    await page.mouse.up();
    return inside;
  };
  expect(await press(300)).toBe(false);
  expect((await shown(page)).crosshair).toBeNull();
  // The axis still does.
  expect(await press(AXIS)).toBe(true);
});

test('a change of the input ends a drag, any other option leaves it alone', async ({ page }) => {
  await ready(page);
  await move(page, 300, 200);
  await page.mouse.down();
  await move(page, 340, 200);
  await update(page, {
    grid: false,
    legend: { background: 0.5 },
    view: { rightBars: 9 },
    crosshair: { labels: false },
  });
  await move(page, 380, 200);
  expect((await shown(page)).rightOffset).toBeCloseTo(5 - 80 / 8, 6);
  await update(page, { input: { drag: false } });
  await move(page, 420, 200);
  expect((await shown(page)).rightOffset).toBeCloseTo(5 - 80 / 8, 6);
  await page.mouse.up();
  await update(page, { input: undefined });
  await drag(page, [300, 200], [340, 200]);
  expect((await shown(page)).rightOffset).toBeCloseTo(5 - 120 / 8, 6);
});

test('crosshair: false has the normal cursor, and the chart is still dragged', async ({ page }) => {
  await ready(page);
  await move(page, 300, 200);
  const cursor = () => root(page).evaluate((root) => root.style.cursor);
  expect(await cursor()).toBe('crosshair');
  // At once, not with the next move.
  await update(page, { crosshair: false });
  expect(await cursor()).toBe('');
  await move(page, 310, 200);
  expect(await cursor()).toBe('');
  await move(page, AXIS, 200);
  expect(await cursor()).toBe('ns-resize');
  await drag(page, [300, 200], [340, 200]);
  expect((await shown(page)).rightOffset).toBe(0);
  await update(page, { crosshair: undefined });
  await move(page, 300, 200);
  expect(await cursor()).toBe('crosshair');
});

test('input: false leaves the buttons of the chart to mouse and keyboard', async ({ page }) => {
  await ready(page, { chart: { input: false } });
  await page.evaluate(() => {
    Object.assign(window, { hits: 0 });
    const run = () => (window as unknown as { hits: number }).hits++;
    const action = { icon: 'remove', label: 'Remove', run } as const;
    window.chart.chart.update({ modules: [window.harness.study('test', { own: true, actions: [action] })] });
  });
  await nextFrame(page);
  expect(await rows(page)).toHaveLength(1);
  const button = page.getByRole('button', { name: 'Remove' });
  await button.click();
  await button.press('Enter');
  expect(await page.evaluate(() => (window as unknown as { hits: number }).hits)).toBe(2);
});
