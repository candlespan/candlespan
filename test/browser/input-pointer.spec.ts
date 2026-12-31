import { expect, test, type Page } from '@playwright/test';
import { confirmLive, firstHistory, mount, nextFrame, open, recordTexts } from './chart-setup.ts';
import { heard, heightOf, mountLine, seen } from './hits-setup.ts';
import { at, drag, indexAt, move, PLOT, ready, shown, wheel } from './input-setup.ts';

const legend = (page: Page) => page.locator('[data-part=legend]');
const bars = (page: Page) => page.evaluate(() => window.harness.generateBars(120, { step: 86_400_000 }));
const close = async (page: Page, index: number) => `Close ${(await bars(page))[index]!.close.toFixed(2)}`;

test('drag pans', async ({ page }) => {
  await ready(page);
  const before = await shown(page);
  await drag(page, [300, 200], [400, 200]);
  const after = await shown(page);
  expect(indexAt(after, 400)).toBeCloseTo(indexAt(before, 300), 6);
  expect(after.barWidth).toBe(8);
});

test('wheel zooms at the pointer and does not scroll the page', async ({ page }) => {
  await ready(page);
  await page.evaluate(() => (document.body.style.height = '3000px'));
  const before = await shown(page);
  await wheel(page, 300, 200, 0, -100);
  const after = await shown(page);
  expect(after.barWidth).toBeGreaterThan(8.5);
  expect(Math.abs(indexAt(after, 300) - indexAt(before, 300)) * after.barWidth).toBeLessThan(1);
  expect(await page.evaluate(() => scrollY)).toBe(0);
});

test('only wheel events over the chart are prevented', async ({ page }) => {
  await ready(page);
  const prevented = await page.evaluate(() =>
    [window.chart.canvas('overlay'), document.body].map((target) => {
      const event = new WheelEvent('wheel', { deltaY: 10, bubbles: true, cancelable: true });
      target.dispatchEvent(event);
      return event.defaultPrevented;
    }),
  );
  expect(prevented).toEqual([true, false]);
});

test('one wheel event is capped, and lines and pages count like pixels', async ({ page }) => {
  await ready(page);
  const zoom = async (init: WheelEventInit) => {
    const before = (await shown(page)).barWidth;
    await page.evaluate((init) => {
      const all = { bubbles: true, cancelable: true, ...(init as WheelEventInit) };
      window.chart.canvas('overlay').dispatchEvent(new WheelEvent('wheel', all));
    }, init as object);
    return (await shown(page)).barWidth / before;
  };
  const huge = await zoom({ deltaY: -10_000 });
  expect(huge).toBeGreaterThan(1.1);
  expect(huge).toBeLessThan(1.3);
  const lines = await zoom({ deltaY: 3, deltaMode: 1 });
  expect(lines).toBeLessThan(0.9);
  expect(lines).toBeGreaterThan(0.75);
  expect(await zoom({ deltaY: -1, deltaMode: 2 })).toBe(huge);
});

test('horizontal wheel pans', async ({ page }) => {
  await ready(page);
  await wheel(page, 300, 200, -80, 0);
  const after = await shown(page);
  expect(after.barWidth).toBe(8);
  expect(after.rightOffset).toBeCloseTo(5 - 10, 6);
});

test('a diagonal swipe does not both pan and zoom', async ({ page }) => {
  await ready(page);
  await page.evaluate(() => {
    for (const [deltaX, deltaY] of [
      [-40, 30],
      [-30, 40],
      [-40, 30],
    ]) {
      const init = { deltaX, deltaY, bubbles: true, cancelable: true };
      window.chart.canvas('overlay').dispatchEvent(new WheelEvent('wheel', init));
    }
  });
  const after = await shown(page);
  expect(after.barWidth).toBe(8);
  expect(after.rightOffset).toBeCloseTo(5 - 110 / 8, 6);
});

test('after a swipe and a pause the wheel zooms again', async ({ page }) => {
  await ready(page);
  await wheel(page, 300, 200, -80, 0);
  await page.waitForTimeout(300);
  await wheel(page, 300, 200, 0, -100);
  expect((await shown(page)).barWidth).toBeGreaterThan(8.5);
});

test('ctrl+wheel zooms', async ({ page }) => {
  await ready(page);
  await page.keyboard.down('Control');
  await wheel(page, 300, 200, 0, -10);
  await page.keyboard.up('Control');
  expect((await shown(page)).barWidth).toBeGreaterThan(8.5);
});

test('wheel over the price axis scales the price', async ({ page }) => {
  await ready(page);
  const { range } = await shown(page);
  await wheel(page, PLOT.width + 20, 200, 0, 100);
  const after = await shown(page);
  expect(after.barWidth).toBe(8);
  expect(after.manual!.max - after.manual!.min).toBeGreaterThan(range.max - range.min);
});

test('price axis drag and reset', async ({ page }) => {
  await ready(page);
  const auto = (await shown(page)).range;
  const x = PLOT.width + 20;
  await drag(page, [x, 200], [x, 260]);
  const scaled = (await shown(page)).manual!;
  expect(scaled.max - scaled.min).toBeGreaterThan(auto.max - auto.min);

  await drag(page, [300, 200], [300, 250]);
  const moved = (await shown(page)).manual!;
  expect(moved.max - scaled.max).toBeCloseTo((50 / PLOT.height) * (scaled.max - scaled.min), 6);

  await page.mouse.dblclick(...(await at(page, x, 200)));
  expect((await shown(page)).manual).toBeNull();
});

test('two quick drags of the price axis are not a double-click', async ({ page }) => {
  await ready(page);
  const x = PLOT.width + 20;
  for (const clickCount of [1, 2]) {
    await move(page, x, 200);
    await page.mouse.down({ clickCount });
    await move(page, x, 240, 4);
    await page.mouse.up({ clickCount });
  }
  expect((await shown(page)).manual).not.toBeNull();
});

test('a symbol update resets a hand-scaled price range', async ({ page }) => {
  await ready(page);
  await drag(page, [PLOT.width + 20, 200], [PLOT.width + 20, 260]);
  expect((await shown(page)).manual).not.toBeNull();
  await page.evaluate(() => {
    window.chart.feed.pages = [window.harness.generateBars(120, { step: 86_400_000 })];
    window.chart.chart.update({ symbol: 'MSFT' });
  });
  await expect(legend(page)).toContainText('C');
  expect((await shown(page)).manual).toBeNull();
});

test('crosshair', async ({ page }) => {
  await recordTexts(page);
  await ready(page);
  // Bar 109 is centered 5.5 + 10 bars of 8 px before the price axis; point a little beside it.
  const x = PLOT.width - 44 - 10 * 8 + 3;
  const y = 123;
  await page.evaluate(() => ((window as unknown as { texts: unknown[] }).texts.length = 0));
  await move(page, x, y);
  await nextFrame(page);
  const expected = await page.evaluate(
    ({ y, plot }) => {
      const h = window.harness;
      const bars = h.generateBars(120, { step: 86_400_000 });
      const { from, to } = h.visibleRange(h.DEFAULT_VIEW, plot.width, bars.length)!;
      const { min, max } = h.autoRange(bars, from, to, 0.01);
      const date = new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short', timeZone: 'UTC' });
      return { price: (max - (y / plot.height) * (max - min)).toFixed(2), time: date.format(bars[109]!.time) };
    },
    { y, plot: PLOT },
  );
  const texts = await page.evaluate(() =>
    (window as unknown as { texts: { text: string }[] }).texts.map((t) => t.text),
  );
  expect(texts).toContain(expected.price);
  expect(texts).toContain(expected.time);
  await expect(legend(page)).toContainText(await close(page, 109));

  await page.mouse.move(900, 600);
  await expect(legend(page)).toContainText(await close(page, 119));
  expect((await shown(page)).crosshair).toBeNull();
});

test('crosshair in the dark theme', async ({ page }) => {
  await mount(page, { theme: 'dark', chart: { timezone: 'Etc/UTC' } });
  await expect(legend(page)).toContainText('C');
  await move(page, 500, 150);
  await nextFrame(page);
  // The default threshold is wider than the contrast of the grid.
  await expect(page.locator('body > div')).toHaveScreenshot('crosshair.png', { threshold: 0.05 });
});

test('the crosshair stays while dragging', async ({ page }) => {
  await ready(page);
  await move(page, 300, 200);
  await page.mouse.down();
  await move(page, 350, 210, 3);
  expect((await shown(page)).crosshair).toEqual({ x: 350, y: 210 });
  await move(page, 900, 600);
  await page.mouse.up();
  expect((await shown(page)).crosshair).toBeNull();
});

test('moving the mouse does not redraw the base layer', async ({ page }) => {
  await page.addInitScript(() => {
    const original = CanvasRenderingContext2D.prototype.drawImage as (...args: unknown[]) => void;
    Object.assign(window, { copies: 0 });
    CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, ...args: unknown[]) {
      (window as unknown as { copies: number }).copies++;
      original.apply(this, args);
    };
  });
  await ready(page);
  await firstHistory(page);
  const copies = () => page.evaluate(() => (window as unknown as { copies: number }).copies);
  const before = await copies();
  await move(page, 300, 100);
  await move(page, 500, 200, 10);
  expect((await shown(page)).crosshair).toEqual({ x: 500, y: 200 });
  expect(await copies()).toBe(before);
});

test('cursor', async ({ page }) => {
  await ready(page);
  const cursor = () => page.locator('[role=group]').evaluate((root) => getComputedStyle(root).cursor);
  await move(page, 300, 200);
  await expect.poll(cursor).toBe('crosshair');
  await move(page, PLOT.width + 10, 200);
  await expect.poll(cursor).toBe('ns-resize');
});

/** The pointer id of the next press, so a test can cancel exactly that pointer. */
async function press(page: Page, x: number, y: number): Promise<number> {
  await page.evaluate(() => {
    addEventListener('pointerdown', (event) => Object.assign(window, { pointerId: event.pointerId }), {
      capture: true,
      once: true,
    });
  });
  await move(page, x, y);
  await page.mouse.down();
  return page.evaluate(() => (window as unknown as { pointerId: number }).pointerId);
}

for (const [name, end] of [
  ['pointercancel', 'pointercancel'],
  ['a lost capture', 'lostpointercapture'],
  ['a context menu', 'contextmenu'],
  ['a window blur', 'blur'],
] as const) {
  test(`${name} ends a drag`, async ({ page }) => {
    await ready(page);
    const pointerId = await press(page, 300, 200);
    await move(page, 350, 200, 3);
    const dragged = (await shown(page)).rightOffset;
    expect(dragged).toBeLessThan(5);
    await page.evaluate(
      ({ end, pointerId }) => {
        const target = end === 'blur' ? window : window.chart.canvas('overlay');
        const event = end === 'blur' ? new Event(end) : new PointerEvent(end, { pointerId, bubbles: true });
        target.dispatchEvent(event);
      },
      { end, pointerId },
    );
    await move(page, 500, 200, 3);
    expect((await shown(page)).rightOffset).toBe(dragged);
    await page.mouse.up();
  });
}

test('only the primary button drags', async ({ page }) => {
  await ready(page);
  for (const button of ['right', 'middle'] as const) {
    await move(page, 300, 200);
    await page.mouse.down({ button });
    await move(page, 400, 200, 3);
    await page.mouse.up({ button });
  }
  expect((await shown(page)).rightOffset).toBe(5);
});

test('a press or drag on Retry reaches the button', async ({ page }) => {
  await open(page);
  await page.evaluate(() => void (window.chart = window.harness.mount({ unknownSymbol: true })));
  const retry = page.getByRole('button', { name: 'Retry' });
  await expect(retry).toBeVisible();
  // Never settles: the chart asks again by itself, and only a press says that it loads.
  await page.evaluate(() => (window.chart.feed.resolveSymbol = () => new Promise(() => {})));
  const box = (await retry.boundingBox())!;
  await page.mouse.move(box.x + 3, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 3, box.y + box.height / 2, { steps: 4 });
  await page.mouse.up();
  await expect(page.locator('[data-part=message]')).toContainText('Loading');
});

test('dragging selects no text, and the page around stays selectable', async ({ page }) => {
  await ready(page);
  await page.evaluate(() => document.body.append('text after the chart, long enough to be selected'));
  await drag(page, [300, 200], [100, 520]);
  expect(await page.evaluate(() => String(getSelection()))).toBe('');
  expect(await page.evaluate(() => getComputedStyle(document.body).userSelect)).not.toBe('none');
});

test('a scaled ancestor does not move the pointer', async ({ page }) => {
  await ready(page);
  await page.evaluate(() => Object.assign(window.chart.box.style, { transform: 'scale(0.5)', transformOrigin: '0 0' }));
  const before = await shown(page);
  // Half the screen pixels of the chart pixels.
  await drag(page, [150, 100], [200, 100]);
  const after = await shown(page);
  expect(indexAt(after, 400)).toBeCloseTo(indexAt(before, 300), 6);
  await move(page, 200, 100);
  expect((await shown(page)).crosshair).toEqual({ x: 400, y: 200 });
  // The price axis starts at half its chart position.
  await move(page, PLOT.width / 2 + 5, 100);
  await expect.poll(() => page.locator('[role=group]').evaluate((root) => root.style.cursor)).toBe('ns-resize');
});

test('in a scaled chart the bars follow a sideways wheel', async ({ page }) => {
  await ready(page);
  await page.evaluate(() => Object.assign(window.chart.box.style, { transform: 'scale(0.5)', transformOrigin: '0 0' }));
  await wheel(page, 150, 100, -40, 0);
  expect((await shown(page)).rightOffset).toBeCloseTo(5 - 80 / 8, 6);
});

test('a click on a line stays one when the page moves the chart under it', async ({ page }) => {
  await mountLine(page, 105);
  const [x, y] = await at(page, 300, Math.round(await heightOf(page, 105)));
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.evaluate(() => {
    const banner = document.createElement('div');
    banner.style.height = '40px';
    document.body.prepend(banner);
  });
  await page.mouse.move(x + 1, y);
  await page.mouse.up();
  expect(await heard(page)).toEqual(['press']);
  expect((await seen(page)).value).toBe(105);
});

test('what tells a drag from a click are pixels of the screen, also in a scaled chart', async ({ page }) => {
  await mountLine(page, 105);
  await page.evaluate(() => Object.assign(window.chart.box.style, { transform: 'scale(0.5)', transformOrigin: '0 0' }));
  const y = (await heightOf(page, 105)) / 2;
  for (const [distance, calls] of [
    [4, ['press']],
    [6, ['press', 'drag', 'move', 'release']],
  ] as const) {
    await move(page, 150, y);
    await page.mouse.down();
    await move(page, 150, y + distance);
    await page.mouse.up();
    expect(await heard(page)).toEqual(calls);
  }
});

test('a scrolled-back view stays still when a bar arrives', async ({ page }) => {
  await ready(page);
  await confirmLive(page);
  await drag(page, [200, 200], [500, 200]);
  await page.mouse.move(900, 600);
  await nextFrame(page);
  const picture = () => page.evaluate(() => window.chart.canvas('base').toDataURL());
  const before = await picture();
  await page.evaluate(() => {
    const last = window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!;
    window.chart.feed.emit({ ...last, time: last.time + 86_400_000 });
  });
  await nextFrame(page);
  expect(await picture()).toBe(before);
});

test('destroy detaches, also in the middle of a drag', async ({ page }) => {
  await page.addInitScript(() => {
    const live: [EventTarget, string, unknown][] = [];
    Object.assign(window, { live });
    const { addEventListener: add, removeEventListener: remove } = EventTarget.prototype;
    const find = (target: EventTarget, type: string, listener: unknown) =>
      live.findIndex((entry) => entry[0] === target && entry[1] === type && entry[2] === listener);
    EventTarget.prototype.addEventListener = function (type, listener, options) {
      if (find(this, type, listener) < 0) {
        live.push([this, type, listener]);
      }
      add.call(this, type, listener, options);
    };
    EventTarget.prototype.removeEventListener = function (type, listener, options) {
      const found = find(this, type, listener);
      if (found >= 0) {
        live.splice(found, 1);
      }
      remove.call(this, type, listener, options);
    };
  });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await open(page);
  const count = () =>
    page.evaluate(() => {
      const { live } = window as unknown as { live: [EventTarget, string][] };
      return live
        .filter(
          ([target]) =>
            target === window || target === document || (target as Element).getAttribute?.('role') === 'group',
        )
        .map(([, type]) => type);
    });
  const before = await count();
  await page.evaluate(() => void (window.chart = window.harness.mount()));
  await expect(legend(page)).toContainText('C');
  expect((await count()).length).toBeGreaterThan(before.length);
  await move(page, 300, 200);
  await page.mouse.down();
  await move(page, 350, 200, 3);
  await page.evaluate(() => window.chart.chart.destroy());
  await page.mouse.move(500, 200, { steps: 3 });
  await page.mouse.up();
  expect(await count()).toEqual(before);
  expect(errors).toEqual([]);
});

test('destroy from a handler of the host is safe', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await ready(page);
  for (const type of ['pointerdown', 'wheel']) {
    const handledAfter = await page.evaluate((type) => {
      window.chart = window.harness.mount();
      const canvas = window.chart.canvas('overlay');
      canvas.addEventListener(type, () => window.chart.chart.destroy(), { once: true });
      canvas.dispatchEvent(
        type === 'wheel'
          ? new WheelEvent(type, { deltaY: 10, bubbles: true, cancelable: true })
          : new PointerEvent(type, { pointerId: 1, button: 0, bubbles: true, cancelable: true }),
      );
      // The canvas is out of the page, but it still reaches the root: nothing may listen there any more.
      const later = new WheelEvent('wheel', { deltaY: 10, bubbles: true, cancelable: true });
      canvas.dispatchEvent(later);
      return later.defaultPrevented;
    }, type);
    expect(handledAfter).toBe(false);
  }
  expect(errors).toEqual([]);
});
