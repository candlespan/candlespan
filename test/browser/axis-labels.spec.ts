// What modules write on the price axis.
import { expect, test, type Page } from '@playwright/test';
import { colored, nextFrame } from './chart-setup.ts';
import { layout, move, ready } from './input-setup.ts';
import { errors, rows } from './modules-setup.ts';
import type { Layer } from '../../src/module-types.ts';
import type { MarkedOptions } from '../helpers/marked.ts';

const MAGENTA = '#ff00ff';
const YELLOW = '#ffff00';
const TEXT = '#ffffff';
/** `controls.popover` that follows from the colors of the harness. */
const POPOVER = '#0d0d0d';
/** Pixels of the page at each end of a side that belong to its round corners. */
const CORNER = 6;
/** Where a label ends: 3 pixels before the edge of the chart. */
const RIGHT = 797;

// The pixels below are counted one by one, and Desktop Safari has two per pixel of the page.
test.use({ deviceScaleFactor: 1 });

type Area = [left: number, top: number, right: number, bottom: number];

/** The rows of a part of the overlay in pixels of the screen, with a color for each. Without alpha it is empty. */
const pixels = (page: Page, area: Area): Promise<string[][]> =>
  page.evaluate(([left, top, right, bottom]) => {
    const context = window.chart.canvas('overlay').getContext('2d')!;
    const width = right - left;
    const { data } = context.getImageData(left, top, width, bottom - top);
    const color = (i: number) => {
      const [r, g, b, a] = data.subarray(4 * i);
      return a ? `#${[r!, g!, b!].map((channel) => channel.toString(16).padStart(2, '0')).join('')}` : '';
    };
    return Array.from({ length: bottom - top }, (_, y) =>
      Array.from({ length: width }, (_, x) => color(y * width + x)),
    );
  }, area);

const count = (rows: string[][], color: string) => rows.flat().filter((each) => each === color).length;

/** Pixels of a white text. Its thin lines are gray on a machine that smooths them more, and hardly any is quite white. */
const written = (rows: string[][]) => rows.flat().filter((each) => /^#([89a-f][0-9a-f])\1\1$/.test(each)).length;

/** Places in the main pane: that of the last price, and one that is far from it. */
async function places(page: Page) {
  const { width, panes } = await layout(page);
  const { height } = panes[0]!;
  const { min, max } = panes[0]!.range!;
  const close = await page.evaluate(() => window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!.close);
  const last = ((max - close) / (max - min)) * height;
  return { width, last, free: last > height / 2 ? 100 : height - 100 };
}

/** Gives the chart a label at each of these places in the main pane, all of them from modules of their own. */
async function mark(page: Page, ...labels: ({ y: number } & MarkedOptions)[]): Promise<void> {
  const { height, range } = (await layout(page)).panes[0]!;
  const marks = labels.map(({ y, ...options }) => ({
    value: range!.max - (y / height) * (range!.max - range!.min),
    options,
  }));
  await page.evaluate((marks) => {
    const { harness, chart } = window;
    chart.chart.update({ modules: marks.map(({ value, options }) => harness.marked(value, options)) });
  }, marks);
  await nextFrame(page);
}

for (const deviceScaleFactor of [1, 2]) {
  test.describe(`${deviceScaleFactor} pixels of the screen per pixel`, () => {
    test.use({ deviceScaleFactor });

    test('the box has the border in its color and the text of the theme, and the last price is filled', async ({
      page,
    }) => {
      const dpr = deviceScaleFactor;
      await ready(page);
      const { width, last, free } = await places(page);
      // Not on a whole pixel, and the border is sharp nevertheless.
      const y = free + 0.3;
      await mark(page, { y });
      const top = Math.round((y - 9) * dpr);
      const box = await pixels(page, [width * dpr, top, RIGHT * dpr, top + 18 * dpr]);
      const inside = box.slice(dpr, -dpr).map((row) => row.slice(dpr, -dpr));
      const straight = (line: string[]) => line.slice(CORNER * dpr, -CORNER * dpr);
      const columns = box[0]!.map((_, x) => straight(box.map((row) => row[x]!)));
      for (const sides of [box.map(straight), columns]) {
        for (const line of [...sides.slice(0, dpr), ...sides.slice(-dpr)]) {
          expect(new Set(line)).toEqual(new Set([MAGENTA]));
        }
        for (const line of sides.slice(dpr, -dpr)) {
          expect(line).not.toContain(MAGENTA);
        }
      }
      // The corners are round.
      expect([box[0]!.at(-1), box.at(-1)!.at(-1), box[0]![0], box.at(-1)![0]]).toEqual(['', '', '', '']);
      expect(written(inside)).toBeGreaterThan(5);
      expect(new Set(straight(inside[dpr]!))).toEqual(new Set([POPOVER]));
      expect(await colored(page, MAGENTA, 'overlay')).toBeLessThanOrEqual(count(box, MAGENTA));
      const middle = Math.round(last * dpr);
      const tag = await pixels(page, [width * dpr, middle - 3 * dpr, RIGHT * dpr, middle + 3 * dpr]);
      expect(new Set(tag.map((row) => row[0]))).toEqual(new Set([TEXT]));
    });
  });
}

test('the label is still there after the crosshair has moved', async ({ page }) => {
  await ready(page);
  const { free } = await places(page);
  await mark(page, { y: free });
  const before = await colored(page, MAGENTA, 'overlay');
  expect(before).toBeGreaterThan(80);
  for (const x of [200, 300]) {
    await move(page, x, 236);
    await nextFrame(page);
    expect(await colored(page, '#0000ff', 'overlay')).toBeGreaterThan(100);
    expect(await colored(page, MAGENTA, 'overlay')).toBe(before);
  }
});

test('a label that comes after its frame is not painted, also not when the crosshair moves', async ({ page }) => {
  await ready(page);
  const { free } = await places(page);
  const { height, range } = (await layout(page)).panes[0]!;
  await page.evaluate(
    (value) => {
      const { harness, chart } = window;
      const late: Layer = {
        async draw(painter) {
          await null;
          painter.axisLabel(value, 'late', '#ff00ff');
        },
      };
      chart.chart.update({ modules: [harness.panesModule([{ layers: [late] }])] });
    },
    range!.max - (free / height) * (range!.max - range!.min),
  );
  await nextFrame(page);
  await move(page, 200, 236);
  await nextFrame(page);
  expect(await colored(page, '#0000ff', 'overlay')).toBeGreaterThan(100);
  expect(await colored(page, MAGENTA, 'overlay')).toBe(0);
});

test('two labels at nearly the same value: one text', async ({ page }) => {
  await ready(page);
  const { width, free } = await places(page);
  // The upper one is drawn first, so the box of the other one covers the lower half of its text.
  const upper = () => pixels(page, [width + CORNER, free - 8 + CORNER, RIGHT - CORNER, free]);
  await mark(page, { y: free }, { y: free + 9, color: YELLOW });
  expect(count(await upper(), POPOVER)).toBe((8 - CORNER) * (RIGHT - 2 * CORNER - width));
  expect(written(await pixels(page, [width + 1, free + 1, RIGHT - 1, free + 17]))).toBeGreaterThan(5);
  await mark(page, { y: free }, { y: free + 15.5, color: YELLOW });
  expect(written(await upper())).toBeGreaterThan(5);
});

test('a text that is wider than the axis covers some of the plot and does not make the axis wider', async ({
  page,
}) => {
  await ready(page);
  const { width, free } = await places(page);
  await mark(page, { y: free, text: '1,234,567.89 EUR' });
  expect((await layout(page)).width).toBe(width);
  const [border, ...inside] = await pixels(page, [0, free - 9, 800, free + 8]);
  const left = inside[8]!.indexOf(MAGENTA); // in the middle, where the border is straight
  expect(left).toBeGreaterThan(0);
  expect(left).toBeLessThan(width - 20);
  expect(count([border!.slice(left)], MAGENTA)).toBeGreaterThanOrEqual(RIGHT - left - 2 * CORNER);
  // Nothing of the text at the border, and nothing of it outside. The corners are round.
  expect(inside.slice(2, -2).every((row) => row[left + 4] === POPOVER && row[RIGHT - 5] === POPOVER)).toBe(true);
  expect(written(inside.map((row) => row.slice(0, left)))).toBe(0);
  expect(written(inside.map((row) => row.slice(left)))).toBeGreaterThan(30);
});

test('next to the last price only that one has a text', async ({ page }) => {
  await ready(page);
  const { width, last } = await places(page);
  const tag = (): Promise<string[][]> =>
    pixels(page, [width + CORNER, Math.ceil(last) - 8, RIGHT - CORNER, Math.floor(last) + 8 - CORNER]);
  const before = await tag();
  await mark(page, { y: last + 9 });
  expect(await tag()).toEqual(before);
  const below = await pixels(page, [width + CORNER, Math.ceil(last) + 10, RIGHT - CORNER, Math.floor(last) + 17]);
  expect(count(below, POPOVER)).toBe(below.length * (RIGHT - 2 * CORNER - width));
});

test('no digit of the axis is cut by a label', async ({ page }) => {
  await ready(page);
  const { width, free } = await places(page);
  const { height, range, ticks } = (await layout(page)).panes[0]!;
  const heights = ticks.map((tick) => ((range!.max - tick) / (range!.max - range!.min)) * height);
  const tick = heights.reduce((a, b) => (Math.abs(b - free) < Math.abs(a - free) ? b : a));
  const digits = () =>
    pixels(page, [width + CORNER + 1, Math.round(tick) - 5, RIGHT - 1 - CORNER, Math.round(tick) + 5]);
  const whole = await digits();
  expect(whole.flat().filter(Boolean).length).toBeGreaterThan(20);
  const seen = { whole: 0, none: 0 };
  for (let distance = -19.5; distance < 20; distance++) {
    // Without a text of its own.
    await mark(page, { y: tick + distance, text: '' });
    const now = await digits();
    if (JSON.stringify(now) === JSON.stringify(whole)) {
      seen.whole++;
    } else if (now.flat().every((color) => ['', POPOVER, MAGENTA].includes(color))) {
      seen.none++;
    }
  }
  expect(seen).toEqual({ whole: 10, none: 30 });
});

test('priceAxis: false has none, a pane of its own has one', async ({ page }) => {
  await ready(page);
  // A value that the axis of the main pane has too: there it would look like a price.
  const { min, max } = (await layout(page)).panes[0]!.range!;
  await page.evaluate(
    (value) => window.chart.chart.update({ modules: [window.harness.marked(value, { own: true })] }),
    (min + max) / 2,
  );
  await nextFrame(page);
  const { width, panes } = await layout(page);
  const middle = Math.round(panes[1]!.top + panes[1]!.height / 2);
  const box = await pixels(page, [width, middle - 10, 800, middle + 10]);
  expect(count(box, MAGENTA)).toBeGreaterThan(80);
  // Counted in the same way: a smooth edge is of this color too.
  expect(count(await pixels(page, [0, 0, 800, 500]), MAGENTA)).toBe(count(box, MAGENTA));
  await page.evaluate(() => window.chart.chart.update({ priceAxis: false }));
  await nextFrame(page);
  expect(await colored(page, MAGENTA, 'overlay')).toBe(0);
});

test('a layer in front covers a later one with "above", as a shape and as a label', async ({ page }) => {
  await ready(page);
  const { free } = await places(page);
  const { height, range } = (await layout(page)).panes[0]!;
  const value = range!.max - (free / height) * (range!.max - range!.min);
  for (const isLast of [false, true]) {
    await page.evaluate(
      ([value, isLast]) => {
        const { harness, chart } = window;
        const painted = (name: string, color: string, order: 'front' | 'above') =>
          harness.panesModule(
            [
              {
                layers: [
                  {
                    order,
                    draw(painter) {
                      painter.rect(100, 0, 50, 50, color);
                      painter.axisLabel(value, name, color);
                    },
                  },
                ],
              },
            ],
            name,
          );
        const modules = [painted('a', '#ff00ff', 'front'), painted('b', '#ffff00', 'above')];
        chart.chart.update({ modules: isLast ? modules.reverse() : modules });
      },
      [value, isLast] as const,
    );
    await nextFrame(page);
    for (const layer of ['base', 'overlay'] as const) {
      expect(await colored(page, MAGENTA, layer)).toBeGreaterThan(80);
      expect(await colored(page, YELLOW, layer)).toBe(0);
    }
  }
});

test('a message over the axis of a narrow chart cuts no label', async ({ page }) => {
  await ready(page);
  await page.evaluate(() => Object.assign(window.chart.box.style, { width: '100px', height: '300px' }));
  await nextFrame(page);
  await mark(page, { y: 20, color: 'nope' }, { y: 20 });
  // What the message covers is known one frame after it.
  await nextFrame(page);
  const covered = await page.evaluate(() => {
    const { picture } = window.chart.chart as unknown as { picture: { rows: { covered: number } } };
    return picture.rows.covered;
  });
  expect(covered).toBeGreaterThan(20);
  expect(await colored(page, MAGENTA, 'overlay')).toBe(0);
  await mark(page, { y: 20, color: 'nope' }, { y: covered + 10 });
  expect(await colored(page, MAGENTA, 'overlay')).toBeGreaterThan(50);
});

test('invalid color: "test: error", and the price stays', async ({ page }) => {
  await ready(page);
  const { width, last } = await places(page);
  const tag = () => pixels(page, [width, Math.round(last) - 7, 800, Math.round(last) + 7]);
  const before = await tag();
  await mark(page, { y: 100, color: 'nope' });
  expect(await rows(page)).toEqual(['test: error']);
  expect(await errors(page)).toEqual([expect.stringMatching(/^module-failed .*Invalid color: nope/)]);
  expect(await colored(page, '#00ff00')).toBeGreaterThan(0);
  expect(await tag()).toEqual(before);
});
