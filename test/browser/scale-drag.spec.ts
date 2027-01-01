// During a drag the price scale stands still, whatever arrives. A line at 105 is held, the prices are from 101 to 109.
import { expect, test, type Page } from '@playwright/test';
import type { Drawn } from '../../src/chart/pane-frame.ts';
import type { Logarithm } from '../../src/module-types.ts';
import { confirmLive, control, nextFrame, recordTexts } from './chart-setup.ts';
import { heard, heightOf, mountLine, seen } from './hits-setup.ts';
import { layout, move, shown } from './input-setup.ts';
import { errors, rows } from './modules-setup.ts';
import type { MountOptions } from './page.ts';
import { emit, grab, scale, still } from './scale-setup.ts';

declare global {
  interface Window {
    broken: Set<string>; // the functions of the logarithm that throw from now on
  }
}

const LINEAR_FOR = 'Linear: AAPL has a price near or below 0';

/** A line that can be moved, and a logarithm whose functions can be broken. */
async function mountDrag(page: Page, options: MountOptions = {}): Promise<void> {
  await mountLine(page, 105, {}, options);
  await page.evaluate(() => {
    window.broken = new Set();
    const check = (name: string) => {
      if (window.broken.has(name)) {
        throw new Error('boom');
      }
    };
    const own: Logarithm = {
      to: (price) => (check('to'), Math.log(price)),
      from: (place) => {
        check('from');
        if (window.broken.has('from, the second time')) {
          window.broken.add('from');
        }
        return Math.exp(place);
      },
      ticks: ({ min, max }) => [Math.ceil(min), Math.floor(max)],
    };
    window.scales = window.harness.logScale(own);
    window.chart.chart.update({ modules: [window.scales, window.line] });
  });
  await confirmLive(page);
  await nextFrame(page);
}

test('a new high and then a price of -5 arrive during a drag', async ({ page }) => {
  await recordTexts(page);
  await mountDrag(page);
  await grab(page);
  const before = await still(page);
  expect(before).toMatchObject({ rows: ['Log'], scale: 'logarithmic' });
  await emit(page, { high: 200 });
  expect(await still(page)).toEqual(before);
  await emit(page, { high: 200, low: -5, close: -5 });
  expect(await still(page)).toEqual(before);
  const { width, panes } = await layout(page);
  const tag = await page.evaluate(
    ([x, y]) => ({
      color: window.harness
        .pixel(window.chart.canvas('overlay'), x! * devicePixelRatio, y! * devicePixelRatio)
        .slice(0, 3),
      text: (window as unknown as { texts: { text: string }[] }).texts.at(-1)!.text,
    }),
    [width + 2, panes[0]!.height - 2],
  );
  expect(tag).toEqual({ color: [255, 255, 255], text: '-5.00' });
  // And it moves on as before.
  await page.mouse.up();
  const after = await still(page);
  expect(after).toMatchObject({ value: before.value, rows: [LINEAR_FOR], scale: 'linear' });
  expect(after.range.min).toBeLessThan(-5);
  expect((await heard(page)).at(-1)).toBe('release');
});

test('a drag on an axis that is linear for a price of -5: the text stays until the release', async ({ page }) => {
  await mountDrag(page);
  // The first bar in view, so that a few new ones push it out.
  const first = await page.evaluate(async () => {
    const { chart, feed } = window.chart;
    const { from } = (chart as unknown as { picture: { drawn: Drawn } }).picture.drawn.layout.visible!;
    feed.pages = [
      window.harness
        .generateBars(120, { step: 86_400_000 })
        .map((bar, i) => (i === from + 1 ? { ...bar, low: -5 } : bar)),
    ];
    chart.reload();
    while (!chart.state.live) {
      await new Promise(requestAnimationFrame);
    }
    return from + 1;
  });
  await confirmLive(page);
  await nextFrame(page);
  await grab(page);
  const before = await still(page);
  expect(before).toMatchObject({ rows: [LINEAR_FOR], scale: 'linear' });
  for (const later of [1, 2, 3, 4]) {
    await emit(page, {}, later);
  }
  const from = await page.evaluate(
    () => (window.chart.chart as unknown as { picture: { drawn: Drawn } }).picture.drawn.layout.visible!.from,
  );
  expect(from).toBeGreaterThan(first);
  expect(await still(page)).toEqual(before);
  await page.mouse.up();
  expect(await still(page)).toMatchObject({ value: before.value, rows: ['Log'], scale: 'logarithmic' });
});

test('setScale during a drag counts after the release, both ways', async ({ page }) => {
  await mountDrag(page);
  await grab(page);
  const before = await still(page);
  await page.evaluate(() => window.scales.set({}));
  expect(await still(page)).toEqual(before);
  await page.mouse.up();
  expect(await still(page)).toMatchObject({ value: before.value, rows: [], scale: 'linear' });

  const y = Math.round(await heightOf(page, before.value));
  await move(page, 300, y);
  await page.mouse.down();
  await move(page, 300, y - 40, 4);
  const linear = await still(page);
  await page.evaluate(() => window.scales.set({ logarithm: { to: Math.log, from: Math.exp, ticks: () => [] } }));
  expect(await still(page)).toEqual(linear);
  await page.mouse.up();
  expect(await still(page)).toMatchObject({ value: linear.value, rows: ['Log'], scale: 'logarithmic' });
});

for (const [name, broken, end] of [
  ['in a frame', 'to', (page: Page) => emit(page, {})],
  ['under a move', 'from', (page: Page, y: number) => move(page, 300, y + 5)],
  // The first one is the price under the pointer, the second one where the line goes.
  [
    'in the call of the line inside of a move',
    'from, the second time',
    (page: Page, y: number) => move(page, 300, y + 5),
  ],
  ['under the release', 'from', (page: Page) => page.mouse.up()],
] as const) {
  test(`the logarithm fails during a drag, ${name}: cancel picture`, async ({ page }) => {
    const thrown: string[] = [];
    page.on('pageerror', (error) => thrown.push(error.message));
    await mountDrag(page);
    const y = await grab(page);
    await page.evaluate((broken) => void window.broken.add(broken), broken);
    await end(page, y);
    const told = await heard(page);
    expect(told.filter((call) => call !== 'move')).toEqual(['drag', 'cancel picture']);
    expect(told.at(-1)).toBe('cancel picture');
    await page.mouse.up();
    await nextFrame(page);
    expect((await seen(page)).value).toBe(105);
    expect([await rows(page), await scale(page)]).toEqual([['scales: error'], 'linear']);
    expect(await errors(page)).toEqual(['module-failed Module "scales" failed: boom']);
    expect(thrown).toEqual([]);

    await page.evaluate(() => void (window.line.seen.calls.length = 0));
    await grab(page);
    await page.mouse.up();
    expect((await heard(page)).filter((call) => call !== 'move')).toEqual(['drag', 'release']);
  });
}

test('its module leaves during a drag: the scale stays until the release, or until the logarithm fails', async ({
  page,
}) => {
  await mountDrag(page);
  await grab(page);
  const before = await still(page);
  await page.evaluate(() => window.chart.chart.update({ modules: [window.line] }));
  expect(await still(page)).toEqual(before);
  const logged: string[] = [];
  page.on('console', (message) => message.type() === 'error' && logged.push(message.text()));
  await page.evaluate(() => void window.broken.add('to'));
  await emit(page, {});
  expect((await heard(page)).at(-1)).toBe('cancel picture');
  await nextFrame(page);
  expect(await still(page)).toMatchObject({ value: 105, rows: [], scale: 'linear' });
  expect(logged).toEqual([expect.stringContaining('Module "scales" failed after it was removed')]);
  await page.mouse.up();
});

test('a resize during a drag keeps the range', async ({ page }) => {
  await mountDrag(page);
  await grab(page);
  const before = await still(page);
  await page.evaluate(() => void (window.chart.box.style.height = '350px'));
  const after = await still(page);
  expect(after).toEqual({ ...before, place: after.place });
  const { height, range } = (await layout(page)).panes[0]!;
  expect(height).toBe(350 - 28);
  // The same factor has the same height again.
  expect((await heightOf(page, Math.sqrt(range!.min * range!.max))) / height).toBeCloseTo(0.5, 9);
  await page.mouse.up();
});

test('a long drag down of a range by hand ends where a price would round to 0, also with another tick size', async ({
  page,
}) => {
  await mountDrag(page, { info: { tickSize: 0.25 } });
  await control(page, 'scalePrice', 1.5);
  const { range } = await shown(page);
  await control(page, 'panBy', 0, -100_000);
  const { range: moved } = await shown(page);
  expect(moved.min).toBeCloseTo(0.51 * 0.25, 9);
  // It is moved, and not another zoom.
  expect(moved.max / moved.min).toBeCloseTo(range.max / range.min, 9);
  expect([await rows(page), await scale(page)]).toEqual([['Log'], 'logarithmic']);
});
