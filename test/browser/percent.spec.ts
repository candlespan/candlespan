// A price axis in percent that a module has asked for: what stands on it, and that the chart always says since when.
import { expect, test, type Page } from '@playwright/test';
import type { Drawn } from '../../src/chart/pane-frame.ts';
import type { Layer } from '../../src/module-types.ts';
import { control, nextFrame, noWebGl, open, recordTexts } from './chart-setup.ts';
import { layout, ready, shown } from './input-setup.ts';
import { picture, rows } from './modules-setup.ts';
import { framesAfter, mountPercent, readFrame } from './percent-setup.ts';
import { daysAt, listen, tick, told } from './scale-setup.ts';

const DAY = 86_400_000;
const WEEK = { pages: [daysAt([93.39, 96, 95.5, 99, 101.24], Date.UTC(2026, 2, 12))] };
const SINCE = '% since the close of Mar 12, 2026';

const dateOf = (time: number) =>
  new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(time);
const change = (price: number, base: number) => {
  const percent = (price / base - 1) * 100;
  return `${percent > 0 ? '+' : ''}${percent.toFixed(2)}%`;
};

/** Every number of a frame is the change since the close that its line names. */
function expectOneBase({ rows, change: shown, legend, axis, first, last }: Awaited<ReturnType<typeof readFrame>>) {
  expect(rows).toEqual([`% since the close of ${dateOf(first.time)}`]);
  const own = change(last.close, first.close);
  expect([shown, legend.endsWith(last.close.toFixed(2))]).toEqual([own, true]);
  expect(axis.slice(-2)).toEqual([own, last.close.toFixed(2)]);
}

/** 120 days of oil that cost less than nothing on one of them, scrolled until a bar soon after that day is the first one. */
async function mountOil(page: Page): Promise<void> {
  const closes = Array.from({ length: 120 }, (_, i) => (i === 9 ? -37.63 : 20 + (i % 7)));
  await mountPercent(page, { pages: [daysAt(closes, Date.UTC(2020, 3, 20) - 9 * DAY)] });
  await page.evaluate(() => {
    const { picture, controls } = window.chart.chart as unknown as {
      picture: { drawn: Drawn };
      controls: { panBy(dx: number, dy: number): void };
    };
    const { visible, view } = picture.drawn.layout;
    controls.panBy((visible!.from - 13) * view.barWidth, 0);
  });
  await nextFrame(page);
}

test('axis, tags, legend and state say percent', async ({ page }) => {
  await mountPercent(page, WEEK);
  const { rows, change, legend, axis, state } = await readFrame(page);
  expect([rows, change, state]).toEqual([[SINCE], '+8.41%', 'percent']);
  expect(legend).toMatch(/Close 101\.24$/);
  expect(axis.slice(-2)).toEqual(['+8.41%', '101.24']);
  expect(axis).toEqual(expect.arrayContaining(['0%', '+2%', '+4%', '+6%']));
  // It was so from the first frame on, so nobody was told of a change.
  expect(new Set(await told(page))).toEqual(new Set(['percent']));
});

test('under the crosshair: the change of that bar, and of the price at the pointer', async ({ page }) => {
  await mountPercent(page, WEEK);
  const x = await page.evaluate(() =>
    (window.chart.chart as unknown as { picture: { drawn: Drawn } }).picture.drawn.frames[0]!.x(2),
  );
  for (const y of [90, 201, 333]) {
    await control(page, 'setCrosshair', { x, y });
    const { rows, change: shown, legend, axis } = await readFrame(page);
    expect([rows, shown]).toEqual([[SINCE], '+2.26%']);
    expect(legend).toMatch(/Close 95\.50$/);
    const [percent, price] = axis.slice(-2);
    expect(percent).toBe(change(Number(price), 93.39));
  }
});

test('scrolled by one bar, and with new bars: line, legend, tag and axis are of one frame', async ({ page }) => {
  await mountPercent(page);
  const seen = await framesAfter(page, [
    null,
    { emit: 104 },
    { emit: 107.5 },
    ...Array(5).fill({ pan: 1 }),
    { pan: -2 },
  ]);
  for (const each of seen) expectOneBase(each);
  expect(new Set(seen.map(({ first }) => first.time)).size).toBeGreaterThan(4);
});

test('oil in April 2020: no percentage since a close below 0, and percent again behind it', async ({ page }) => {
  await mountOil(page);
  await told(page);
  const frames = await framesAfter(page, [null, ...Array(8).fill({ pan: 1 })]);
  const lost = frames.filter(({ state }) => state === 'price');
  expect(lost.length).toBeGreaterThan(0);
  for (const { rows, axis, legend } of lost) {
    expect(rows).toEqual(['No percentage: at or below 0 at the close of Apr 20, 2020']);
    expect([...axis, legend].join(' ')).not.toContain('%');
  }
  for (const frame of frames) if (!lost.includes(frame)) expectOneBase(frame);
  expect([frames[0]!.state, frames.at(-1)!.state]).toEqual(['percent', 'percent']);
  // Each change once. The axis has another width in percent, so a scroll can come to that day twice.
  const states = frames.map(({ state }) => state);
  expect(await told(page)).toEqual(states.filter((state, i) => i > 0 && state !== states[i - 1]));
});

test('the line is spoken when it comes, not while the base moves, and once more when the base is lost', async ({
  page,
}) => {
  await mountOil(page);
  await page.evaluate(() => {
    window.scales.set({});
    // Only what is spoken.
    window.chart.chart.update({ onChange: undefined });
  });
  await nextFrame(page);
  await listen(page);
  await page.evaluate(() => window.scales.set({ labels: 'percent' }));
  await nextFrame(page);
  const { rows } = await readFrame(page);
  await framesAfter(page, [{ pan: -1 }, { pan: -1 }, { pan: 1 }]);
  const heard = async () => (await told(page)).filter(Boolean).map((text) => text.replaceAll('\u00a0', ' '));
  expect(await heard()).toEqual(rows);
  for (let i = 0; i < 9 && (await readFrame(page)).state === 'percent'; i++) await framesAfter(page, [{ pan: 1 }]);
  await framesAfter(page, [null, null]);
  expect(await heard()).toEqual(['No percentage: at or below 0 at the close of Apr 20, 2020']);
});

test('an indicator, a line of a module and the accessible name write prices', async ({ page }) => {
  await mountPercent(page, WEEK);
  await page.evaluate(() => {
    const { indicators, sma, panesModule } = window.harness;
    const line = panesModule([{ layers: [] }]);
    line.attach = ({ main }) =>
      void main.addLayer({ draw: (painter) => painter.axisLabel(97, main.format(97), '#ff00ff') });
    const average = indicators({ available: [sma], initial: [{ id: 'sma', inputs: { length: 2 } }], controls: false });
    window.chart.chart.update({ modules: [window.scales, line, average] });
  });
  await nextFrame(page);
  const { rows, values, axis } = await readFrame(page);
  expect([rows, values]).toEqual([
    [SINCE, 'SMA 2'],
    ['+8.41%', expect.stringMatching(/^100\.12/)],
  ]);
  expect(axis).toContain('97.00');
  await expect(page.locator('[role=group]').first()).toHaveAttribute('aria-label', 'AAPL, 1D, 101.24');
});

test('a price format of the page writes the lower line of the tags', async ({ page }) => {
  await mountPercent(page, WEEK);
  await page.evaluate(() => window.chart.chart.update({ priceAxis: { format: (price) => `${price} EUR` } }));
  expect((await readFrame(page)).axis.slice(-2)).toEqual(['+8.41%', '101.24 EUR']);
});

test('without a legend, or without the axis, the line stays', async ({ page }) => {
  await mountPercent(page, WEEK);
  for (const [options, legend] of [
    [{ legend: false }, ''],
    [{ legend: { prices: false }, priceAxis: false }, expect.stringMatching(/^[^%]+$/)],
  ] as const) {
    await page.evaluate((options) => window.chart.chart.update(options), options);
    const frame = await readFrame(page);
    expect([frame.rows, frame.change, frame.legend]).toEqual([[SINCE], '', legend]);
    await expect(page.locator('[data-part=legend-row]')).toBeVisible();
  }
});

test('a range by hand stays through both changes', async ({ page }) => {
  await mountPercent(page, WEEK);
  const own = { min: 80, max: 120 };
  await page.evaluate((range) => {
    (window.chart.chart as unknown as { viewState: { manualRange: unknown } }).viewState.manualRange = range;
  }, own);
  for (const labels of ['price', 'percent'] as const) {
    await page.evaluate((labels) => window.scales.set({ labels }), labels);
    const { manual, range } = await shown(page);
    expect([manual, range]).toEqual([own, own]);
  }
  expect((await readFrame(page)).axis).toEqual(expect.arrayContaining(['-10%', '0%', '+20%']));
});

test('in German and in Polish', async ({ page }) => {
  await mountPercent(page, { ...WEEK, locale: 'de' });
  expect((await readFrame(page)).axis.slice(-2)).toEqual(['+8,41\u00a0%', '101,24']);
  await page.evaluate(() => {
    const { language, pl } = window.harness;
    window.chart.chart.update({ modules: [language(pl), window.scales] });
  });
  const { rows, axis } = await readFrame(page);
  expect([rows, axis.slice(-2)]).toEqual([['% od zamknięcia: 12 mar 2026'], ['+8,41%', '101,24']]);
});

for (const width of [1280, 390]) {
  test(`${width} px with an SMA, a type and a logarithm: one below the other, and nothing under the axis`, async ({
    page,
  }) => {
    await open(page);
    await page.evaluate((width) => {
      const { mount, blocks, indicators, sma, percentScale } = window.harness;
      const average = indicators({ available: [sma], initial: [{ id: 'sma' }] });
      window.chart = mount({
        width,
        chart: { modules: [average, percentScale(true), blocks({ derived: true, name: 'Heikin-Ashi' })] },
      });
    }, width);
    await expect
      .poll(() => rows(page))
      .toEqual(['Heikin-Ashi', expect.stringMatching(/^Log · % since the close of /), expect.stringMatching(/^SMA/)]);
    const plot = (await page.locator('[aria-roledescription]').boundingBox())!.x + (await layout(page)).width;
    let bottom = 0;
    for (const part of [page.locator('[data-part=legend]'), ...(await page.locator('[data-part=legend-row]').all())]) {
      const box = (await part.boundingBox())!;
      expect(box.y).toBeGreaterThanOrEqual(bottom);
      expect(box.x + box.width).toBeLessThanOrEqual(plot);
      bottom = box.y + box.height;
    }
  });
}

test('the module leaves: the picture is the one before it', async ({ page }) => {
  await ready(page);
  const before = await picture(page);
  await page.evaluate(() => window.chart.chart.update({ modules: [window.harness.percentScale()] }));
  await nextFrame(page);
  expect((await picture(page)) === before).toBe(false);
  await page.evaluate(() => window.chart.chart.update({ modules: [] }));
  await nextFrame(page);
  expect((await picture(page)) === before).toBe(true);
  expect([await rows(page), await page.evaluate(() => window.chart.chart.state.priceLabels)]).toEqual([[], 'price']);
});

test('prices that tick move no base', async ({ page }) => {
  await recordTexts(page);
  await mountPercent(page);
  const before = await readFrame(page);
  await tick(page, { close: 103.5 }, 3);
  const after = await readFrame(page);
  expect([after.rows, after.last.close]).toEqual([before.rows, 103.5]);
  expectOneBase(after);
});

test('without WebGL2: the state has what was chosen, and there is no line', async ({ page }) => {
  await noWebGl(page);
  await open(page);
  const labels = await page.evaluate(() => {
    window.scales = window.harness.percentScale();
    window.chart = window.harness.mount({ chart: { modules: [window.scales] } });
    const before = window.chart.chart.state.priceLabels;
    window.scales.set(null);
    return [before, window.chart.chart.state.priceLabels];
  });
  expect([labels, await rows(page)]).toEqual([['percent', 'price'], []]);
});

test('a legend that is higher in prices than in percent, and bars at the left edge that decide which: the picture comes to rest', async ({
  page,
}) => {
  await open(page);
  const restless = await page.evaluate(async () => {
    const { harness } = window;
    // The same widths on every machine.
    CanvasRenderingContext2D.prototype.measureText = (text) => ({ width: 7 * text.length }) as TextMetrics;
    const day = 86_400_000;
    // One bar has no percentage. Which bar is the first in view depends on how wide the axis is.
    const pages = [
      Array.from({ length: 100 }, (_, i) => {
        const close = i === 64 ? 0 : 850;
        return { time: Date.UTC(2026, 0, 1) + i * day, open: close, high: close, low: close, close };
      }),
    ];
    const frames = async (count: number) => {
      for (let i = 0; i < count; i++) await new Promise(requestAnimationFrame);
    };
    const found: number[] = [];
    for (let width = 330; width <= 360; width += 1) {
      let draws = 0;
      const draw: Layer['draw'] = (_, { legendHeight }) => void (legendHeight >= 0 && draws++);
      const chart = harness.mount({
        width,
        height: 260,
        pages,
        theme: { ...harness.colors, fontFamily: 'monospace' },
        chart: {
          legend: false,
          view: { barWidth: 8, rightBars: 0 },
          modules: [
            harness.percentScale(),
            harness.study('reads', { layer: { range: () => null, draw, legend: () => null } }),
          ],
        },
      });
      await frames(12);
      const before = draws;
      await frames(4);
      if (draws > before) found.push(width);
      chart.chart.destroy();
      chart.box.remove();
    }
    return found;
  });
  expect(restless).toEqual([]);
});
