// What ends a press, a hold and a taken input.
import { expect, test, type Page } from '@playwright/test';
import { COVERED } from '../../src/page-life.ts';
import { expectCandles, nextFrame } from './chart-setup.ts';
import { heard as heardOfLine, heightOf, mountLine, seen, view } from './hits-setup.ts';
import { move } from './input-setup.ts';
import { errors, trackActive } from './modules-setup.ts';
import { allHeard, click, cursor, heard, mountTaker, touchAction, under } from './point-input-setup.ts';

const active = (page: Page) => page.evaluate(() => window.active.size);

const pointer = (page: Page, type: string, init: { button?: number; buttons?: number } = {}) =>
  page.evaluate(
    ({ type, init }) => {
      const { left, top } = window.chart.box.getBoundingClientRect();
      const place = { clientX: left + 300, clientY: top + 240 };
      const event = new PointerEvent(type, {
        pointerId: window.pointerId,
        pointerType: 'mouse',
        bubbles: true,
        cancelable: true,
        ...place,
        ...init,
      });
      window.chart.canvas('overlay').dispatchEvent(event);
    },
    { type, init },
  );

const update = (page: Page, change: object) =>
  page.evaluate((change) => {
    window.chart.feed.pages = [
      window.harness.generateBars(120, { step: 'interval' in change ? 3_600_000 : 86_400_000 }),
    ];
    window.chart.chart.update(change);
  }, change);

interface End {
  reason: string;
  end(page: Page): Promise<unknown>;
}

/** A press or a hold ends, and the input goes on. */
const stays: Record<string, End> = {
  pointercancel: { reason: 'pointer', end: (page) => pointer(page, 'pointercancel') },
  lostpointercapture: { reason: 'pointer', end: (page) => pointer(page, 'lostpointercapture') },
  'the window loses the focus': {
    reason: 'pointer',
    end: (page) => page.evaluate(() => window.dispatchEvent(new Event('blur'))),
  },
  'the right button': { reason: 'pointer', end: (page) => pointer(page, 'contextmenu', { button: 2 }) },
  'a button that went up outside': { reason: 'pointer', end: (page) => pointer(page, 'pointermove', { buttons: 0 }) },
  'another interval': {
    reason: 'interval',
    end: async (page) => (await update(page, { interval: '1h' }), expectCandles(page)),
  },
  Escape: { reason: 'escape', end: (page) => page.keyboard.press('Escape') },
  'the page is hidden': {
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
    end: (page) => page.evaluate((name) => void dispatchEvent(new Event(name)), COVERED),
  },
  'input: { wheel: false }': { reason: 'input', end: (page) => update(page, { input: { wheel: false } }) },
};

/** The input ends too. */
const drops: Record<string, End & { told?: string[]; after?(page: Page): Promise<unknown>; failure?: string }> = {
  'another symbol': {
    reason: 'symbol',
    end: async (page) => (await update(page, { symbol: 'MSFT' }), expectCandles(page)),
  },
  'input: false': {
    reason: 'input',
    end: (page) => update(page, { input: false }),
    after: (page) => update(page, { input: undefined }),
  },
  'the module leaves': {
    reason: 'module',
    end: (page) => page.evaluate(() => window.chart.chart.update({ modules: [window.under] })),
  },
  'another module takes it': {
    reason: 'taken',
    end: (page) =>
      page.evaluate(() => {
        const rival = window.harness.inputTaker({ name: 'rival' });
        window.chart.chart.update({ modules: [window.taker, window.under, rival] });
        rival.start();
        rival.end();
      }),
  },
  'end()': { reason: 'taken', told: [], end: (page) => page.evaluate(() => window.taker.end()) },
};

for (const held of [false, true]) {
  const what = held ? 'a hold' : 'a press';
  /** Goes down, and with a hold more than 5 px. */
  const begin = async (page: Page) => {
    await page.evaluate(() =>
      document.documentElement.addEventListener('pointerdown', ({ pointerId }) => (window.pointerId = pointerId), {
        capture: true,
        once: true,
      }),
    );
    await move(page, 300, 200);
    await page.mouse.down();
    if (held) {
      await move(page, 300, 240);
    }
    expect(await heard(page)).toEqual(held ? ['drag 300 200', 'to 300 240'] : []);
  };

  for (const [name, { reason, end }] of Object.entries(stays)) {
    test(`${what} ends: ${name}. The input is still on`, async ({ page }) => {
      await mountTaker(page);
      await begin(page);
      await end(page);
      await move(page, 302, held ? 260 : 202);
      await page.mouse.up();
      expect(await heard(page)).toEqual(held ? [`hold cancel ${reason}`] : []);
      await click(page, 320, 200);
      expect(await heard(page)).toEqual(['press 320 200']);
    });
  }

  for (const [name, { reason, told = [`cancel ${reason}`], end, after }] of Object.entries(drops)) {
    test(`${what} and the input end: ${name}`, async ({ page }) => {
      await trackActive(page);
      await mountTaker(page, { isOff: true, cursor: 'copy' });
      await move(page, 300, 200);
      const before = [await active(page), await touchAction(page), await cursor(page)];
      await page.evaluate(() => window.taker.start());
      expect(await touchAction(page)).toBe('none');
      await begin(page);
      await end(page);
      const chart = await view(page);
      await move(page, 340, 260);
      await page.mouse.up();
      expect(await heard(page)).toEqual([...(held ? [`hold cancel ${reason}`] : []), ...told]);
      expect(await view(page)).toEqual(chart);
      await after?.(page);
      await nextFrame(page);
      await move(page, 300, 200);
      expect([await active(page), await touchAction(page), await cursor(page)]).toEqual(before);
      expect(await page.evaluate(() => document.querySelectorAll('[inert]').length)).toBe(0);
      // It is off: a press is for the line again.
      await click(page, 300, Math.round(await heightOf(page, 105)));
      expect([await under(page), await allHeard(page)]).toEqual([['press line'], []]);
    });
  }

  test(`${what} and the input end: chart.destroy()`, async ({ page }) => {
    await trackActive(page);
    await mountTaker(page);
    await begin(page);
    await page.evaluate(() => window.chart.chart.destroy());
    await page.mouse.up();
    expect(await heard(page)).toEqual([...(held ? ['hold cancel destroyed'] : []), 'cancel destroyed']);
    await page.evaluate(() => window.chart.box.remove());
    const left = await active(page);
    await page.evaluate(() => (window.chart = window.harness.mount()));
    await page.evaluate(() => window.chart.chart.destroy());
    expect(await active(page)).toBe(left);
  });
}

test('a throw in press: the module is out, and a press is for the line again', async ({ page }) => {
  const y = await mountTaker(page, { fails: true });
  await click(page, 300, y);
  expect(await heard(page)).toEqual([`press 300 ${y}`, 'cancel module']);
  expect(await errors(page)).toEqual([expect.stringContaining('module-failed')]);
  // The second click of a double click would come now, so this one is somewhere else.
  await click(page, 340, y);
  expect([await under(page), await heard(page), await touchAction(page)]).toEqual([['press line'], [], 'pan-y']);
});

test('a double click for the last point presses nothing under it, later it does', async ({ page }) => {
  const y = await mountTaker(page, { points: 1 });
  await click(page, 300, y, { clickCount: 2 });
  expect([await heard(page), await under(page)]).toEqual([[`press 300 ${y}`], []]);
  await page.waitForTimeout(600);
  await click(page, 300, y);
  expect(await under(page)).toEqual(['press line']);
});

test('another symbol: it hears of it before `watch`, `onChange` and the signal of `scope`', async ({ page }) => {
  await mountTaker(page);
  const order = await page.evaluate(() => {
    const { chart, harness, taker } = window;
    const order: string[] = [];
    const watcher = harness.study('watcher', {
      attach({ scope, watch }) {
        scope().signal.addEventListener('abort', () => order.push('abort'));
        watch(({ symbol }) => order.push(`watch ${symbol}`));
      },
    });
    chart.chart.update({ modules: [taker, watcher], onChange: ({ symbol }) => order.push(`page ${symbol}`) });
    order.length = 0;
    taker.heard.push = (...told) => order.push(...told);
    chart.chart.update({ symbol: 'MSFT' });
    return order;
  });
  expect(order.slice(0, 2)).toEqual(['cancel symbol', 'abort']);
  expect(order).toEqual(expect.arrayContaining(['watch MSFT', 'page MSFT']));
});

test('it is taken in the middle of a drag of a line: the line is back, and the mouse that goes up presses nothing', async ({
  page,
}) => {
  await mountLine(page, 105);
  const y = Math.round(await heightOf(page, 105));
  await move(page, 300, y);
  await page.mouse.down();
  await move(page, 300, y + 40);
  await page.evaluate(() => {
    window.taker = window.harness.inputTaker();
    window.chart.chart.update({ modules: [window.line, window.taker] });
    window.taker.start();
  });
  const before = await view(page);
  await move(page, 340, y + 60);
  await page.mouse.up();
  expect([(await heardOfLine(page)).at(-1), (await seen(page)).value]).toEqual(['cancel taken', 105]);
  expect([await view(page), await heard(page)]).toEqual([before, []]);
  await click(page, 300, y);
  expect(await heard(page)).toEqual([`press 300 ${y}`]);
});

test('it is taken in the middle of a pan: the pan goes on', async ({ page }) => {
  await mountTaker(page, { isOff: true });
  const { rightOffset } = await view(page);
  await move(page, 300, 200);
  await page.mouse.down();
  await move(page, 320, 200);
  await page.evaluate(() => window.taker.start());
  await move(page, 340, 200);
  await page.mouse.up();
  expect((await view(page)).rightOffset).toBeCloseTo(rightOffset - 5, 6);
  expect(await heard(page)).toEqual([]);
});
