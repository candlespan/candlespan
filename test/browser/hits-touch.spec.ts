// A finger on something that a module lets it drag. How the touches are made: see touch.ts.
import { expect, test, type Page } from '@playwright/test';
import type { GrabLineOptions } from '../helpers/grab-line.ts';
import { colored, nextFrame, pressAt } from './chart-setup.ts';
import { heard, heightOf, mountLine, seen, sendMenu, view, watchMenus } from './hits-setup.ts';
import { shown } from './input-setup.ts';
import { tap, toucher } from './touch.ts';

test.use({ hasTouch: true });

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

const scrolled = (page: Page) => page.evaluate(() => scrollY);

/** A chart with a line in a page that can be scrolled, and a finger. */
async function setup(page: Page, browserName: string, line?: GrabLineOptions) {
  await mountLine(page, 105, line);
  await page.evaluate(() => (document.body.style.height = '3000px'));
  return { touch: await toucher(page, browserName), y: Math.round(await heightOf(page, 105)) };
}

/** Upwards, as somebody who scrolls down, after the finger has rested. */
async function swipe(touch: Awaited<ReturnType<typeof toucher>>, y: number, rest = 0): Promise<void> {
  await touch('start', [0, 300, y]);
  await wait(rest);
  for (let way = 15; way <= 120; way += 15) {
    await touch('move', [0, 300, y - way]);
  }
  await touch('end', [0, 300, y - 120]);
}

test.describe('what scrolls the page', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'synthetic PointerEvents scroll nothing');

  test('a finger that drags a line does not scroll the page', async ({ page, browserName }) => {
    const { touch, y } = await setup(page, browserName);
    await swipe(touch, y);
    await nextFrame(page);
    expect(await scrolled(page)).toBe(0);
    const calls = await heard(page);
    expect([calls[0], calls.at(-1)]).toEqual(['drag', 'release']);
    expect(calls.slice(1, -1).every((call) => call === 'move')).toBe(true);
    // The whole way has arrived.
    expect(Math.abs((await heightOf(page, (await seen(page)).value)) - y + 120)).toBeLessThan(1);
  });

  // In a shadow root the browser goes on with its host, and nothing of the chart hears of that.
  for (const place of ['page', 'shadow root'] as const) {
    test(`the element under the finger is taken out of the ${place}: the drag goes on, scrollY 0`, async ({
      page,
      browserName,
    }) => {
      const { touch, y } = await setup(page, browserName);
      await page.evaluate(
        ({ y, place }) => {
          const { box } = window.chart;
          const host = document.createElement('div');
          document.body.append(host);
          if (place === 'shadow root') {
            host.attachShadow({ mode: 'open' }).append(box);
          }
          const label = document.createElement('div');
          Object.assign(label.style, {
            position: 'absolute',
            left: '280px',
            top: `${y - 10}px`,
            width: '40px',
            height: '20px',
          });
          label.addEventListener('touchstart', () => setTimeout(() => label.remove()));
          box.querySelector('[role=group]')!.append(label);
        },
        { y, place },
      );
      const labels = () =>
        page.evaluate(() => window.chart.box.querySelectorAll('[role=group] > div[style*="280px"]').length);
      expect(await labels()).toBe(1);
      await touch('start', [0, 300, y]);
      await expect.poll(labels).toBe(0);
      for (let way = 15; way <= 120; way += 15) {
        await touch('move', [0, 300, y - way]);
      }
      await touch('end', [0, 300, y - 120]);
      await nextFrame(page);
      expect(await scrolled(page)).toBe(0);
      expect((await heard(page)).filter((call) => call !== 'move')).toEqual(['drag', 'release']);
    });
  }

  test('a swipe over a line that needs a tap scrolls the page and moves nothing', async ({ page, browserName }) => {
    const { touch, y } = await setup(page, browserName, { needsTap: true });
    await swipe(touch, y);
    await expect.poll(() => scrolled(page)).toBeGreaterThan(0);
    expect(await seen(page)).toEqual({ value: 105, calls: [] });
  });

  test('a tap on it, then the same swipe moves it', async ({ page, browserName }) => {
    const { touch, y } = await setup(page, browserName, { needsTap: true });
    await tap(touch, 300, y);
    await swipe(touch, y);
    await nextFrame(page);
    expect(await scrolled(page)).toBe(0);
    expect((await heard(page)).filter((call) => call !== 'move')).toEqual(['press', 'drag', 'release']);
  });

  test('600 ms, then a swipe: the page scrolls, no menu', async ({ page, browserName }) => {
    const { touch, y } = await setup(page, browserName, { needsTap: true, menu: true });
    await swipe(touch, y, 600);
    await expect.poll(() => scrolled(page)).toBeGreaterThan(0);
    expect(await seen(page)).toEqual({ value: 105, calls: [] });
  });

  test('600 ms on a line that can be dragged, then a move: the line moves, scrollY 0', async ({
    page,
    browserName,
  }) => {
    const { touch, y } = await setup(page, browserName, { menu: true });
    await swipe(touch, y, 600);
    await nextFrame(page);
    expect(await scrolled(page)).toBe(0);
    expect((await heard(page)).filter((call) => call !== 'move')).toEqual(['drag', 'release']);
  });

  test('after "input changes" the next swipe scrolls the page', async ({ page, browserName }) => {
    const { touch, y } = await setup(page, browserName);
    await touch('start', [0, 300, y]);
    for (const way of [10, 20, 30]) {
      await touch('move', [0, 300, y - way]);
    }
    await page.evaluate(() => window.chart.chart.update({ input: { wheel: false } }));
    await touch('end', [0, 300, y - 30]);
    expect(await scrolled(page)).toBe(0);
    await swipe(touch, y + 60);
    await expect.poll(() => scrolled(page)).toBeGreaterThan(0);
    expect((await heard(page)).at(-1)).toBe('cancel input');
  });
});

test('a tap on the line does not toggle the crosshair, one beside it does', async ({ page, browserName }) => {
  const { touch, y } = await setup(page, browserName);
  await tap(touch, 300, y);
  expect((await shown(page)).crosshair).toBeNull();
  expect(await heard(page)).toEqual(['press']);
  await tap(touch, 500, y + 60);
  expect((await shown(page)).crosshair).not.toBeNull();
  await tap(touch, 200, y);
  expect((await shown(page)).crosshair).not.toBeNull();
});

test('no crosshair during a drag, also of a module that asks for no frame, and it is back after it', async ({
  page,
  browserName,
}) => {
  const { touch } = await setup(page, browserName);
  await page.evaluate(() => {
    const hold = { move() {}, release() {}, cancel() {} };
    const layer = { draw() {}, hit: () => ({ distance: 0, drag: () => hold }) };
    window.chart.chart.update({ modules: [window.harness.panesModule([{ layers: [layer] }], 'quiet')] });
  });
  const crosshair = async () => {
    await nextFrame(page);
    return colored(page, '#0000ff', 'overlay');
  };
  await tap(touch, 300, 200);
  expect(await crosshair()).toBeGreaterThan(0);
  await touch('start', [0, 300, 200]);
  await touch('move', [0, 300, 240]);
  expect(await crosshair()).toBe(0);
  await touch('end', [0, 300, 240]);
  expect(await crosshair()).toBeGreaterThan(0);
});

test('20 px beside the line it is still grabbed, 24 px beside it is not', async ({ page, browserName }) => {
  const { touch } = await setup(page, browserName);
  for (const [off, calls] of [
    [24, 0],
    [20, 1],
  ] as const) {
    await nextFrame(page);
    const y = Math.round(await heightOf(page, 105)); // another one once the chart has moved
    await touch('start', [0, 300, y + off]);
    await touch('move', [0, 360, y + off]);
    await touch('end', [0, 360, y + off]);
    expect((await heard(page)).filter((call) => call === 'drag')).toHaveLength(calls);
  }
  // Grabbed at its side, it has not jumped to the finger.
  expect((await seen(page)).value).toBeCloseTo(105, 6);
});

test('a line that only selects: a tap 12 px beside it picks it, 13 px beside it toggles the crosshair', async ({
  page,
  browserName,
}) => {
  const { touch } = await setup(page, browserName, { only: 'press' });
  const y = await heightOf(page, 105);
  await tap(touch, 300, Math.floor(y + 12));
  expect([await heard(page), (await shown(page)).crosshair]).toEqual([['press'], null]);
  await tap(touch, 500, Math.floor(y + 13));
  expect(await heard(page)).toEqual(['press']);
  expect((await shown(page)).crosshair).not.toBeNull();
});

test('a second finger before the 5 px pinches, after them it does nothing', async ({ page, browserName }) => {
  const { touch, y: first } = await setup(page, browserName);
  await touch('start', [0, 300, first]);
  await touch('start', [1, 400, first]);
  await touch('move', [0, 250, first]);
  await touch('move', [1, 450, first]);
  await touch('end', [1, 450, first]);
  await touch('end', [0, 250, first]);
  const pinched = await view(page);
  expect(pinched.barWidth).toBeCloseTo(16, 1);
  expect(await seen(page)).toEqual({ value: 105, calls: [] });

  const y = Math.round(await heightOf(page, 105));
  await touch('start', [0, 300, y]);
  await touch('move', [0, 300, y + 20]);
  await touch('start', [1, 400, y]);
  await touch('move', [1, 450, y + 30]);
  await touch('move', [0, 300, y + 30]);
  await touch('end', [1, 450, y + 30]);
  await touch('move', [0, 300, y + 40]);
  await touch('end', [0, 300, y + 40]);
  expect(await view(page)).toEqual(pinched);
  expect((await heard(page)).filter((call) => call !== 'move')).toEqual(['drag', 'release']);
  expect(Math.abs((await heightOf(page, (await seen(page)).value)) - y - 40)).toBeLessThan(1);
});

/** A finger that stays where it is. */
async function hold(touch: Awaited<ReturnType<typeof toucher>>, x: number, y: number, ms = 600): Promise<void> {
  await touch('start', [0, x, y]);
  await wait(ms);
  await touch('end', [0, x, y]);
}

test('600 ms and up: menu, and a press only if it is not taken', async ({ page, browserName }) => {
  for (const menu of [true, false]) {
    const { touch, y } = await setup(page, browserName, { menu });
    await hold(touch, 300, y);
    expect(await heard(page)).toEqual(menu ? ['menu'] : ['menu', 'press']);
    expect((await shown(page)).crosshair).toBeNull();
  }
});

test('499 ms and up: press, from 500 ms on: menu', async ({ page, browserName }) => {
  const { touch, y } = await setup(page, browserName, { menu: true });
  for (const [ms, calls] of [
    [300, ['press']],
    [499, ['press']],
    [500, ['menu']],
  ] as const) {
    await page.evaluate(() => void (window.line.seen.calls.length = 0));
    await pressAt(page, 0);
    await touch('start', [0, 300, y]);
    await pressAt(page, ms);
    await touch('end', [0, 300, y]);
    expect(await heard(page)).toEqual(calls);
  }
});

test('600 ms beside every hit toggles the crosshair, as before', async ({ page, browserName }) => {
  const { touch, y } = await setup(page, browserName, { menu: true });
  await hold(touch, 500, y + 60);
  expect((await shown(page)).crosshair).not.toBeNull();
  await hold(touch, 500, y + 60);
  expect((await shown(page)).crosshair).toBeNull();
  expect(await heard(page)).toEqual([]);
});

test('600 ms and a second finger: a pinch, no menu', async ({ page, browserName }) => {
  const { touch, y } = await setup(page, browserName, { menu: true });
  await touch('start', [0, 300, y]);
  await wait(600);
  await touch('start', [1, 400, y]);
  await touch('move', [0, 250, y]);
  await touch('move', [1, 450, y]);
  await touch('end', [1, 450, y]);
  await touch('end', [0, 250, y]);
  expect((await view(page)).barWidth).toBeCloseTo(16, 1);
  expect(await heard(page)).toEqual([]);
});

test('two fingers that rest are no menu, also when the chart leaves a pinch to the page', async ({
  page,
  browserName,
}) => {
  const { touch, y } = await setup(page, browserName, { menu: true });
  await page.evaluate(() => window.chart.chart.update({ input: { pinch: false } }));
  await touch('start', [0, 300, y]);
  await touch('start', [1, 400, y]);
  await wait(600);
  await touch('end', [1, 400, y]);
  await touch('end', [0, 300, y]);
  expect(await heard(page)).not.toContain('menu');
});

test('the menu event that a browser sends for a finger asks nobody, and is prevented where somebody has a menu', async ({
  page,
  browserName,
}) => {
  const { touch, y } = await setup(page, browserName, { menu: true });
  const menus = await watchMenus(page);
  const send = async () => {
    for (const off of [20, 24]) {
      await sendMenu(page, 300, y + off, { pointerType: 'touch' });
    }
  };
  await pressAt(page, 0); // the finger is up at once, however long the steps between take
  await touch('start', [0, 300, y]);
  await send();
  expect([await menus(), await heard(page)]).toEqual([[true, false], []]);
  await touch('end', [0, 300, y]);
  expect(await heard(page)).toEqual(['press']);
  // Some browsers send it once the finger is up.
  await send();
  expect([await menus(), await heard(page)]).toEqual([[true, false], ['press']]);
});

for (const change of ['another symbol', 'destroy()']) {
  test(`${change} in a menu that is not taken: no press, no crosshair, no error`, async ({ page, browserName }) => {
    const thrown: string[] = [];
    page.on('pageerror', (error) => thrown.push(error.message));
    const { touch, y } = await setup(page, browserName, { menu: false });
    await page.evaluate((change) => {
      const { chart, line } = window;
      const { calls } = line.seen;
      calls.push = (...told) => {
        if (change === 'destroy()') {
          chart.chart.destroy();
        } else {
          chart.chart.update({ symbol: 'MSFT' });
        }
        return Array.prototype.push.apply(calls, told);
      };
    }, change);
    await hold(touch, 300, y);
    expect(await heard(page)).toEqual(['menu']);
    const crosshair = () => (window.chart.chart as unknown as { controls: { crosshair: unknown } }).controls.crosshair;
    expect(await page.evaluate(crosshair)).toBeNull();
    expect(thrown).toEqual([]);
  });
}
