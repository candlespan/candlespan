// Whatever ends a drag without a release: the line is back where it was, and the next drag works.
import { expect, test, type Page } from '@playwright/test';
import type { Hold } from '../../src/module-types.ts';
import { control, expectCandles, mount, nextFrame } from './chart-setup.ts';
import { heard, heightOf, mountLine, seen, valueAt, view } from './hits-setup.ts';
import { at, move, ready } from './input-setup.ts';
import { errors, trackActive } from './modules-setup.ts';

declare global {
  interface Window {
    onCancel(): void;
  }
}

test.use({ hasTouch: true });

/** An event of the pointer that is down. */
const pointer = (page: Page, type: string, pointerType = 'mouse') =>
  page.evaluate(
    ({ type, pointerType }) => {
      const event = new PointerEvent(type, {
        pointerId: window.pointerId,
        pointerType,
        bubbles: true,
        cancelable: true,
      });
      window.chart.canvas('overlay').dispatchEvent(event);
    },
    { type, pointerType },
  );

interface End {
  reason: string;
  end(page: Page): Promise<unknown>;
  /** What was taken away comes back. */
  after?(page: Page): Promise<unknown>;
  mouseOnly?: true; // a finger that rests sends the same event
}

const withFormat = (page: Page, works: boolean) =>
  page.evaluate((works) => {
    const format = (price: number) => {
      if (!works) {
        throw new Error('no format');
      }
      return price.toFixed(2);
    };
    window.chart.chart.update({ priceAxis: { format } });
  }, works);

const display = (page: Page, value: string) =>
  page.evaluate((value) => void (window.chart.box.style.display = value), value);

const another = (page: Page, change: { symbol: string } | { interval: '1h' }) =>
  page.evaluate((change) => {
    window.chart.feed.pages = [
      window.harness.generateBars(120, { step: 'interval' in change ? 3_600_000 : 86_400_000 }),
    ];
    window.chart.chart.update(change);
  }, change);

const ends: Record<string, End> = {
  Escape: {
    reason: 'escape',
    async end(page) {
      await page.evaluate(() => {
        Object.assign(window, { keys: [] });
        document.addEventListener('keydown', ({ key }) => (window as unknown as { keys: string[] }).keys.push(key));
      });
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
      // A dialog of the page closes only with the second one.
      expect(await page.evaluate(() => (window as unknown as { keys: string[] }).keys)).toEqual(['Escape']);
    },
  },
  pointercancel: { reason: 'pointer', end: (page) => pointer(page, 'pointercancel') },
  lostpointercapture: {
    reason: 'pointer',
    end: (page) =>
      page.evaluate(() => window.chart.box.querySelector('[role=group]')!.releasePointerCapture(window.pointerId)),
  },
  blur: { reason: 'pointer', end: (page) => page.evaluate(() => window.dispatchEvent(new Event('blur'))) },
  'a hidden page': {
    reason: 'hidden',
    end: (page) =>
      page.evaluate(() => {
        for (const state of ['hidden', 'visible']) {
          Object.defineProperty(document, 'visibilityState', { configurable: true, value: state });
          document.dispatchEvent(new Event('visibilitychange'));
        }
      }),
  },
  'a dialog over the page': {
    reason: 'covered',
    end: (page) =>
      page.evaluate(() => {
        const { customDialog, mount } = window.harness;
        const dialog = customDialog({ name: 'deposit', title: 'Deposit', content() {} });
        // Of another chart.
        const { chart } = mount({ chart: { modules: [dialog] } });
        const { deposit } = chart.modules as unknown as { deposit: { open(): void; close(): void } };
        deposit.open();
        deposit.close();
        chart.destroy();
      }),
  },
  'the menu of the right button': { reason: 'pointer', end: (page) => pointer(page, 'contextmenu'), mouseOnly: true },
  'another symbol': { reason: 'symbol', end: (page) => another(page, { symbol: 'MSFT' }), after: expectCandles },
  'another interval': { reason: 'interval', end: (page) => another(page, { interval: '1h' }), after: expectCandles },
  'input changes': {
    reason: 'input',
    end: (page) => page.evaluate(() => window.chart.chart.update({ input: { wheel: false } })),
  },
  'the module leaves': {
    reason: 'module',
    end: (page) => page.evaluate(() => window.chart.chart.update({ modules: [] })),
    after: (page) => page.evaluate(() => window.chart.chart.update({ modules: [window.line] })),
  },
  'a format that throws': {
    reason: 'picture',
    end: (page) => withFormat(page, false),
    after: (page) => withFormat(page, true),
  },
  'the chart loses its size': {
    reason: 'picture',
    end: (page) => display(page, 'none'),
    after: (page) => display(page, ''),
  },
  'the chart is moved in the page': {
    reason: 'pointer',
    end: (page) =>
      page.evaluate(() => {
        const bar = window.harness.study('bar', { element: document.createElement('div') });
        window.chart.chart.update({ modules: [window.line, bar] });
      }),
    after: (page) => page.evaluate(() => window.chart.chart.update({ modules: [window.line] })),
  },
  'chart.destroy()': { reason: 'destroyed', end: (page) => page.evaluate(() => window.chart.chart.destroy()) },
};

/** A mouse or a finger. It goes on where it is when the chart is gone or hidden. */
async function pointerOf(page: Page, kind: string) {
  const [left, top] = await at(page, 0, 0);
  if (kind === 'mouse') {
    return {
      down: async (x: number, y: number) => (await page.mouse.move(left + x, top + y), page.mouse.down()),
      move: (x: number, y: number) => page.mouse.move(left + x, top + y, { steps: 3 }),
      up: () => page.mouse.up(),
    };
  }
  const session = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove', x: number, y: number) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints: [{ x: left + x, y: top + y }] });
  return {
    down: (x: number, y: number) => touch('touchStart', x, y),
    move: async (x: number, y: number) => (await touch('touchMove', x, y - 10), touch('touchMove', x, y)),
    up: () => session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }),
  };
}

for (const kind of ['mouse', 'touch']) {
  for (const [name, { reason, end, after, mouseOnly }] of Object.entries(ends)) {
    if (mouseOnly && kind === 'touch') {
      continue;
    }
    test(`${kind}: ${name}`, async ({ page, browserName }) => {
      test.skip(kind === 'touch' && browserName !== 'chromium', 'only there a test can touch for real');
      const thrown: string[] = [];
      page.on('pageerror', (error) => thrown.push(error.message));
      await mountLine(page, 105);
      const y = Math.round(await heightOf(page, 105));
      const held = await pointerOf(page, kind);
      await held.down(300, y);
      await held.move(300, y + 40);
      expect((await seen(page)).value).toBeLessThan(104.9);
      await end(page);
      await nextFrame(page);
      const before = await view(page);
      await held.move(380, y + 60);
      // What is told of the end is told once, and nothing after it.
      const told = await heard(page);
      expect(told.filter((call) => call !== 'move')).toEqual(['drag', `cancel ${reason}`]);
      expect(told.at(-1)).toBe(`cancel ${reason}`);
      expect((await seen(page)).value).toBe(105);
      expect(await view(page)).toEqual(before);
      await held.up();
      expect(await heard(page)).toEqual(told);
      expect(thrown).toEqual([]);
      if (reason === 'destroyed') {
        return;
      }

      await after?.(page);
      await nextFrame(page);
      await page.evaluate(() => void (window.line.seen.calls.length = 0));
      const next = Math.round(await heightOf(page, 105));
      const moved = await valueAt(page, (await heightOf(page, 105)) + 30);
      await held.down(300, next);
      await held.move(300, next + 30);
      await held.up();
      expect((await heard(page)).filter((call) => call !== 'move')).toEqual(['drag', 'release']);
      expect((await seen(page)).value).toBeCloseTo(moved, 2);
    });
  }
}

for (const [kind, title, scaled] of [
  ['mouse', 'that fits', false],
  ['mouse', 'scaled by hand', true],
  ['touch', 'that fits', false],
] as const) {
  test(`${kind}: a chart with a range ${title} loses its size while it is panned, and keeps its place`, async ({
    page,
    browserName,
  }) => {
    test.skip(kind === 'touch' && browserName !== 'chromium', 'only there a test can touch for real');
    await ready(page);
    if (scaled) {
      await control(page, 'scalePrice', 2);
    }
    const held = await pointerOf(page, kind);
    await held.down(300, 200);
    await held.move(380, 200);
    await nextFrame(page);
    const before = await view(page);
    expect([before.rightOffset, before.manualRange !== null]).toEqual([-5, scaled]);
    await display(page, 'none');
    await held.move(420, 220);
    await held.up();
    await display(page, '');
    await expectCandles(page);
    expect(await view(page)).toEqual(before);
    await held.down(300, 200);
    await held.move(340, 200);
    await held.up();
    expect((await view(page)).rightOffset).toBeCloseTo(-10, 6);
  });
}

for (const [name, inCancel] of [
  ['symbol and interval in one update: the drag ends once, because of the symbol', {}],
  ['a hit whose cancel changes an option: nobody hears of the new symbol before the abort', { crosshair: false }],
] as const) {
  test(name, async ({ page }) => {
    await mountLine(page, 105);
    const y = Math.round(await heightOf(page, 105));
    await move(page, 300, y);
    await page.mouse.down();
    await move(page, 300, y + 40);
    // Before anybody hears of the new symbol, and before its scope ends.
    const order = await page.evaluate((inCancel) => {
      const { chart, line } = window;
      const { calls } = line.seen;
      const order: string[] = [];
      const watcher = window.harness.study('watcher', {
        attach({ scope, watch }) {
          scope().signal.addEventListener('abort', () => order.push('abort', calls.at(-1)!));
          watch(({ symbol }) => order.push(symbol));
        },
      });
      chart.chart.update({ modules: [line, watcher] });
      calls.push = (...told) => {
        chart.chart.update(inCancel);
        return Array.prototype.push.apply(calls, told);
      };
      chart.chart.update({ symbol: 'MSFT', interval: '1h' });
      return order;
    }, inCancel);
    expect(order).toEqual(['AAPL', 'abort', 'cancel symbol', 'MSFT']);
    await page.mouse.up();
  });
}

test('a reload of the same symbol, and a pane of another module that goes: the drag goes on', async ({ page }) => {
  await mountLine(page, 50, { own: true });
  await page.evaluate(() => {
    const above = window.harness.panesModule([{ layers: [] }, { layers: [], range: { min: 0, max: 1 } }], 'above');
    window.chart.chart.update({ modules: [above, window.line] });
  });
  await nextFrame(page);
  const y = Math.round(await heightOf(page, 50, 2));
  await move(page, 300, y);
  await page.mouse.down();
  await move(page, 300, y + 10, 2);
  await page.evaluate(() => window.chart.chart.update({ modules: [window.line], crosshair: false }));
  await page.evaluate(async () => {
    const { chart, feed } = window.chart;
    feed.pages = [window.harness.generateBars(120, { step: 86_400_000 })];
    chart.reload();
    while (!chart.state.live) {
      await new Promise(requestAnimationFrame);
    }
  });
  await nextFrame(page);
  await move(page, 300, y + 20, 2);
  const value = (await valueAt(page, y + 20, 1)).toFixed(2);
  await page.mouse.up();
  expect((await heard(page)).filter((call) => call !== 'move')).toEqual(['drag', 'release']);
  expect((await seen(page)).calls.slice(-2)).toEqual([`move ${value}`, `release ${value}`]);
});

test('destroy leaves no listener on window and document', async ({ page }) => {
  await trackActive(page);
  await mount(page, { pages: ['pending'] });
  const active = () => page.evaluate(() => window.active.size);
  await page.evaluate(() => window.chart.chart.destroy());
  await page.evaluate(() => window.chart.box.remove());
  const empty = await active();
  await page.evaluate(() => {
    window.line = window.harness.grabLine(105);
    window.chart = window.harness.mount({ chart: { modules: [window.line] } });
  });
  await expectCandles(page);
  await nextFrame(page);
  const idle = await active();
  const y = Math.round(await heightOf(page, 105));
  const hold = async () => {
    await move(page, 300, y);
    await page.mouse.down();
    expect(await active()).toBe(idle + 4);
  };
  await hold();
  await page.mouse.up();
  expect(await active()).toBe(idle);
  await hold();
  await move(page, 300, y + 40);
  await page.evaluate(() => window.chart.chart.destroy());
  expect(await active()).toBe(empty);
  await page.mouse.up();
});

/** What a module does when it hears of the end of its drag. */
const reactions: Record<string, () => void> = {
  'destroys the chart': () => void (window.onCancel = () => window.chart.chart.destroy()),
  'changes the input': () => void (window.onCancel = () => window.chart.chart.update({ input: { keyboard: false } })),
  'chooses another symbol': () => void (window.onCancel = () => window.chart.chart.update({ symbol: 'TSLA' })),
};
/** `y` is where the line is once it is back. */
const causes: Record<string, (y: number) => void> = {
  'the input': () => window.chart.chart.update({ input: { wheel: false } }),
  'the symbol': () => window.chart.chart.update({ symbol: 'MSFT' }),
  'another press': (y) => {
    const init = { pointerId: 77, pointerType: 'mouse', isPrimary: true, button: 0, buttons: 1, bubbles: true };
    const { left, top } = window.chart.box.getBoundingClientRect();
    window.chart
      .canvas('overlay')
      .dispatchEvent(new PointerEvent('pointerdown', { ...init, clientX: left + 200, clientY: top + y }));
  },
};

for (const [name, react] of Object.entries(reactions)) {
  for (const [cause, end] of Object.entries(causes)) {
    test(`a module that ${name} when its drag is cancelled by ${cause}`, async ({ page }) => {
      const thrown: string[] = [];
      page.on('pageerror', (error) => thrown.push(error.message));
      await trackActive(page);
      await mountLine(page, 105);
      const active = () => page.evaluate(() => window.active.size);
      const idle = await active();
      const y = Math.round(await heightOf(page, 105));
      await move(page, 300, y);
      await page.mouse.down();
      await move(page, 300, y + 40);
      await page.evaluate(react);
      await page.evaluate(() => {
        const { calls } = window.line.seen;
        calls.push = (...told) => {
          if (told[0]!.startsWith('cancel')) {
            window.onCancel();
          }
          return Array.prototype.push.apply(calls, told);
        };
      });
      await page.evaluate(end, y);
      await page.mouse.up();
      expect((await heard(page)).filter((call) => call.startsWith('cancel'))).toHaveLength(1);
      // Nobody listens for the end of a drag that is over, or to the page around a chart that is gone.
      if (name === 'destroys the chart') {
        expect(await active()).toBeLessThan(idle);
      } else {
        expect(await active()).toBe(idle);
      }
      expect(thrown).toEqual([]);
    });
  }
}

test('a cancel that fails while the chart is destroyed is in the console, and the chart is gone', async ({ page }) => {
  await mountLine(page, 105);
  const y = Math.round(await heightOf(page, 105));
  await page.evaluate(() => {
    const hold: Hold = {
      move() {},
      release() {},
      cancel() {
        throw new Error('not put back');
      },
    };
    const layer = { draw() {}, hit: () => ({ distance: 0, drag: () => hold }) };
    window.chart.chart.update({ modules: [window.harness.panesModule([{ layers: [layer] }], 'bad')] });
  });
  await nextFrame(page);
  await move(page, 300, y);
  await page.mouse.down();
  await move(page, 300, y + 40);
  // Read inside of the page: Firefox hands out only "Error" for an error that is logged alone.
  const logged = await page.evaluate(() => {
    const logged: string[] = [];
    console.error = (error) => logged.push(String(error));
    window.chart.chart.destroy();
    return logged;
  });
  await page.mouse.up();
  expect(logged).toEqual(['ChartError: Module "bad" failed: not put back']);
  expect(await errors(page)).toEqual([]);
  await expect(page.locator('[role=group]')).toHaveCount(0);
});
