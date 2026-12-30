// A module takes every press on the plot. What ends that is in point-input-ends.spec.ts.
import { expect, test } from '@playwright/test';
import { confirmLive, nextFrame, noWebGl, open, recordTexts } from './chart-setup.ts';
import { heightOf, view } from './hits-setup.ts';
import { drag, layout, move, shown, wheel } from './input-setup.ts';
import { errors } from './modules-setup.ts';
import { allHeard, click, crosses, cursor, heard, mountTaker, nameCross, under } from './point-input-setup.ts';

test('two clicks, a drag between them moves the chart and presses nothing', async ({ page }) => {
  const y = await mountTaker(page, { drag: 'null' });
  await click(page, 300, y);
  await allHeard(page);
  const { rightOffset } = await view(page);
  await drag(page, [300, 200], [340, 220]);
  expect((await view(page)).rightOffset).toBeCloseTo(rightOffset - 5, 6);
  // The end of a line would stand where the drag began without the last one.
  expect(await allHeard(page)).toEqual(['move 300 200', 'drag 300 200', 'move 340 220']);
  await click(page, 340, 220);
  expect(await heard(page)).toEqual(['press 340 220']);
  expect(await under(page)).toEqual([]);
});

test('a drag that ends outside of the chart: the mouse is out', async ({ page }) => {
  await mountTaker(page, { drag: 'none' });
  await move(page, 300, 200);
  await allHeard(page);
  await drag(page, [300, 200], [300, -5]);
  expect(await allHeard(page)).toEqual(['move 300 200', 'out']);
});

test('input: { drag: false }: a drag does nothing, a click is a press', async ({ page }) => {
  await mountTaker(page, { drag: 'null' }, { chart: { input: { drag: false } } });
  const before = await view(page);
  await drag(page, [300, 200], [340, 220]);
  await click(page, 300, 200);
  expect(await view(page)).toEqual(before);
  expect(await heard(page)).toEqual(['drag 300 200', 'press 300 200']);
});

test('a hold: the chart stands still, a new high moves no scale, and the release has the value of the last move', async ({
  page,
}) => {
  await mountTaker(page);
  await confirmLive(page);
  const before = await view(page);
  const { range } = await shown(page);
  await move(page, 300, 200);
  await page.mouse.down();
  await move(page, 300, 240, 2);
  await page.evaluate(() => {
    const last = window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!;
    window.chart.feed.emit({ ...last, high: last.high + 50 });
  });
  expect((await shown(page)).range).toEqual(range);
  await move(page, 300, 250);
  await page.mouse.up();
  expect(await heard(page)).toEqual(['drag 300 200', 'to 300 220', 'to 300 240', 'to 300 250', 'release']);
  expect(await view(page)).toEqual(before);
  expect((await shown(page)).range.max).toBeGreaterThan(range.max + 20);
});

test('the wheel and End work between two presses', async ({ page }) => {
  await mountTaker(page);
  await click(page, 300, 200);
  const before = await shown(page);
  await wheel(page, 300, 200, 0, -200);
  expect((await shown(page)).barWidth).toBeGreaterThan(before.barWidth);
  await page.keyboard.press('End');
  expect((await shown(page)).rightOffset).toBe(before.rightOffset);
  await click(page, 310, 200);
  expect(await heard(page)).toEqual(['press 300 200', 'press 310 200']);
});

test('the crosshair follows the mouse, `cross` holds it at a bar and a price while the chart is panned, null gives it back', async ({
  page,
}) => {
  await recordTexts(page);
  await mountTaker(page, { drag: 'null' });
  await nameCross(page);
  await move(page, 300, 200);
  await nextFrame(page);
  const [atMouse] = (await crosses(page)).slice(-1);
  await page.evaluate(() => window.taker.cross({ index: 100, value: 105 }));
  await nextFrame(page);
  const [held] = (await crosses(page)).slice(-1);
  expect(held).toMatch(/^105\.00 cross/);
  await drag(page, [300, 200], [340, 200]);
  await wheel(page, 300, 220, 0, -100);
  expect(new Set(await crosses(page))).toEqual(new Set([held]));
  // Out of the picture there is none, and also not the one of the mouse.
  await page.evaluate(() => window.taker.cross({ index: 100, value: 1000 }));
  await nextFrame(page);
  expect(await crosses(page)).toEqual([]);
  await page.evaluate(() => window.taker.cross(null));
  await page.keyboard.press('End');
  await nextFrame(page);
  expect(await crosses(page)).not.toEqual([]);
  expect(atMouse).not.toBe(held);
});

test('older bars while `cross` holds it: no frame shows another bar', async ({ page }) => {
  await recordTexts(page);
  await mountTaker(page, { drag: 'null' }, { bars: 300 });
  await nameCross(page);
  await page.evaluate(() => window.taker.cross({ index: 60, value: 105 }));
  const day = await page.evaluate(
    () =>
      (window.chart.chart as unknown as { loader: { bars: { time: number }[] } }).loader.bars[60]!.time / 86_400_000,
  );
  const length = () =>
    page.evaluate(() => (window.chart.chart as unknown as { loader: { bars: unknown[] } }).loader.bars.length);
  const before = await length();
  await page.evaluate(() => {
    const [first] = (window.chart.chart as unknown as { loader: { bars: { time: number }[] } }).loader.bars;
    const older = window.harness.generateBars(80, { step: 86_400_000 });
    const shift = first!.time - older.at(-1)!.time - 86_400_000;
    window.chart.feed.pages.push(older.map((bar) => ({ ...bar, time: bar.time + shift })));
  });
  for (let i = 0; i < 6 && (await length()) === before; i++) await drag(page, [200, 200], [600, 200]);
  await expect.poll(length).toBeGreaterThan(before);
  await nextFrame(page);
  expect(new Set(await crosses(page))).toEqual(new Set([`105.00 cross ${day}`]));
});

test('crosshair: false: that of the pointer is off, that of `cross` is drawn with its labels', async ({ page }) => {
  await recordTexts(page);
  await mountTaker(page, {}, { chart: { crosshair: false } });
  await nameCross(page);
  await move(page, 300, 200);
  await nextFrame(page);
  expect(await crosses(page)).toEqual([]);
  await page.evaluate(() => window.taker.cross({ index: 100, value: 105 }));
  await nextFrame(page);
  expect((await crosses(page))[0]).toMatch(/^105\.00 cross/);
  await page.evaluate(() => window.taker.end());
  await nextFrame(page);
  await crosses(page);
  await move(page, 310, 200);
  await nextFrame(page);
  expect(await crosses(page)).toEqual([]);
});

test('the cursor: crosshair, its own, ns-resize over the axis, and the one of before after the end', async ({
  page,
}) => {
  const y = await mountTaker(page, { cursor: 'copy' }, { chart: { crosshair: false } });
  await move(page, 300, y);
  expect(await cursor(page)).toBe('copy');
  await move(page, 770, 200);
  expect(await cursor(page)).toBe('ns-resize');
  await move(page, 300, 200);
  await page.evaluate(() => window.taker.end());
  // Without a move of the mouse.
  expect(await cursor(page)).toBe('auto');
  await page.evaluate(() => window.chart.chart.update({ modules: [(window.taker = window.harness.inputTaker())] }));
  await page.evaluate(() => window.taker.start());
  expect(await cursor(page)).toBe('crosshair');
});

test('only the main pane: a press in the second pane and on both axes is as without it', async ({ page }) => {
  await mountTaker(page, {}, { extraPanes: 1 });
  await page.evaluate(() => {
    const extra = window.harness.pickable([{ name: 'own', value: 50 }], { own: true });
    window.chart.chart.update({ modules: [window.taker, (window.under = extra)] });
  });
  await nextFrame(page);
  const inPane = Math.round(await heightOf(page, 50, 1));
  // No hit is asked while a module has the input.
  await click(page, 300, inPane);
  expect([await under(page), await heard(page)]).toEqual([[], []]);
  const before = await shown(page);
  await drag(page, [300, inPane + 10], [340, inPane + 10]);
  expect((await shown(page)).rightOffset).toBeCloseTo(before.rightOffset - 5, 6);
  await drag(page, [770, 100], [770, 140]);
  expect((await shown(page)).manual).not.toBeNull();
  const { height } = await layout(page);
  await click(page, 300, height + 10);
  expect(await heard(page)).toEqual([]);
});

test('a module takes the input in attach: the first load does not end it', async ({ page }) => {
  await mountTaker(page, { isOff: true });
  await page.evaluate(() => {
    const { harness, chart } = window;
    chart.chart.destroy();
    chart.box.remove();
    window.taker = harness.inputTaker({ atOnce: true });
    window.chart = harness.mount({ chart: { modules: [window.taker] } });
  });
  await expect.poll(() => page.evaluate(() => window.chart.chart.state.status)).toBe('ready');
  await nextFrame(page);
  await click(page, 300, 200);
  expect(await heard(page)).toEqual(['press 300 200']);
});

test('input: false from the start: "input" after the call, and nothing is taken', async ({ page }) => {
  const y = await mountTaker(page, { isOff: true }, { chart: { input: false } });
  const heard = await page.evaluate(async () => {
    window.taker.start();
    const during = [...window.taker.heard];
    await Promise.resolve();
    return [during, [...window.taker.heard]];
  });
  expect(heard).toEqual([[], ['cancel input']]);
  await page.evaluate(() => window.chart.chart.update({ input: undefined }));
  await click(page, 300, y);
  expect(await under(page)).toEqual(['press line']);
});

test('a chart that cannot draw: the input hears "input" after the call', async ({ page }) => {
  await noWebGl(page);
  await open(page);
  const heard = await page.evaluate(async () => {
    const taker = window.harness.inputTaker({ atOnce: true });
    window.chart = window.harness.mount({ chart: { modules: [taker] } });
    const during = [...taker.heard];
    await Promise.resolve();
    taker.cross({ index: 1, value: 1 });
    taker.end();
    return [during, taker.heard];
  });
  expect(heard).toEqual([[], ['cancel input']]);
});

test('nothing of this ends it: a reload, a new bar, a theme, a language, another size, an option, another list with it in it', async ({
  page,
}) => {
  await mountTaker(page);
  await page.evaluate(async () => {
    const { chart, feed, box, setLook } = window.chart;
    const next = async () => {
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
    };
    feed.pages = [window.harness.generateBars(120, { step: 86_400_000 })];
    chart.reload();
    while (!chart.state.live) await next();
    const last = window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!;
    feed.emit({ ...last, time: last.time + 86_400_000 });
    await next();
    setLook({ theme: 'light', locale: 'pl-PL' });
    await next();
    box.style.width = '700px';
    await next();
    chart.update({ legend: false, crosshair: false });
    await next();
    chart.update({ modules: [window.under, window.taker] });
    await next();
  });
  await click(page, 300, 200);
  expect([await heard(page), await errors(page)]).toEqual([['press 300 200'], []]);
});
