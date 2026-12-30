// A logarithm that a module puts on the price axis: what is drawn, and what the chart says about it.
import { expect, test, type Page } from '@playwright/test';
import type { ChartModule, Layer, Logarithm } from '../../src/module-types.ts';
import { colored, control, nextFrame, noWebGl, open, recordTexts } from './chart-setup.ts';
import { heightOf } from './hits-setup.ts';
import { layout, ready, shown } from './input-setup.ts';
import { errors, picture, rows } from './modules-setup.ts';
import type { MountOptions } from './page.ts';
import { daysAt, listen, scale, tick, told } from './scale-setup.ts';

const LINEAR_FOR = 'Linear: WTI has a price near or below 0';

/** A chart of a symbol with another name than the page has for it, and a logarithm in window.scales. */
async function mountLog(page: Page, options: MountOptions = {}): Promise<void> {
  await open(page);
  await page.evaluate((options) => {
    window.scales = window.harness.logScale();
    window.told = [];
    const { modules = [], ...chart } = options.chart ?? {};
    window.chart = window.harness.mount({
      info: { name: 'WTI' },
      ...options,
      chart: { onChange: ({ scale }) => window.told.push(scale), ...chart, modules: [...modules, window.scales] },
    });
  }, options);
  await expect.poll(() => page.evaluate(() => window.chart.chart.state.status)).not.toBe('loading');
  await nextFrame(page);
}

/** The label at the lower end of the price axis: its color, and what was written last. */
async function lowestTag(page: Page) {
  const { width, panes } = await layout(page);
  return page.evaluate(
    ([x, y]) => ({
      color: window.harness
        .pixel(window.chart.canvas('overlay'), x! * devicePixelRatio, y! * devicePixelRatio)
        .slice(0, 3),
      text: (window as unknown as { texts: { text: string }[] }).texts.at(-1)!.text,
    }),
    [width + 2, panes[0]!.height - 2],
  );
}

test('a logarithm: factors have the same height, the legend says Log', async ({ page }) => {
  await mountLog(page, {
    pages: [daysAt(Array.from({ length: 120 }, (_, i) => 1000 ** (i / 119)))],
    chart: { view: { barWidth: 6 } },
  });
  const [one, ten, hundred, thousand] = [
    await heightOf(page, 1),
    await heightOf(page, 10),
    await heightOf(page, 100),
    await heightOf(page, 1000),
  ];
  expect(one - ten).toBeGreaterThan(100);
  expect(ten - hundred).toBeCloseTo(one - ten, 6);
  expect(hundred - thousand).toBeCloseTo(one - ten, 6);
  const { ticks } = (await layout(page)).panes[0]!;
  expect(ticks).toEqual(expect.arrayContaining([1, 10, 100, 1000]));
  expect([await scale(page), await rows(page)]).toEqual(['logarithmic', ['Log']]);
  // It was so from the first frame on, so nobody was told of a change.
  expect(new Set(await told(page))).toEqual(new Set(['logarithmic']));
});

test('oil in April 2020: linear while a price at or below 0 is in view, and nobody has to choose again', async ({
  page,
}) => {
  const closes = Array.from({ length: 120 }, (_, i) => (i === 9 ? -36.98 : 20 + (i % 7)));
  await mountLog(page, { pages: [daysAt(closes)] });
  expect([await rows(page), await scale(page)]).toEqual([['Log'], 'logarithmic']);
  await told(page);
  await control(page, 'panBy', 300, 0);
  expect([await rows(page), await scale(page)]).toEqual([[LINEAR_FOR], 'linear']);
  expect((await shown(page)).range.min).toBeLessThan(-36.98);
  await control(page, 'toLatest');
  expect([await rows(page), await scale(page)]).toEqual([['Log'], 'logarithmic']);
  expect(await told(page)).toEqual(['linear', 'logarithmic']);
});

test('the text is spoken when it changes, and not again for a new price', async ({ page }) => {
  await ready(page, { info: { name: 'WTI' } });
  await listen(page);
  await page.evaluate(() => {
    window.scales = window.harness.logScale();
    window.chart.chart.update({ modules: [window.scales] });
  });
  await nextFrame(page);
  await tick(page, {}, 5);
  expect(await told(page)).toEqual(['Log']);
  await tick(page, { low: -1 }, 5);
  expect(await told(page)).toEqual([LINEAR_FOR]);
});

for (const place of ['update', 'draw', 'legend'] as const) {
  test(`a module that sets its scale again in every ${place}: Log stays, and is spoken once`, async ({ page }) => {
    await ready(page);
    await listen(page);
    const seen = await page.evaluate(async (place) => {
      const { chart, feed, box } = window.chart;
      const logarithm: Logarithm = { to: Math.log, from: Math.exp, ticks: () => [] };
      const again: ChartModule = {
        name: 'again',
        attach({ main, setScale }) {
          const set = () => (setScale({ logarithm }), null);
          main.addLayer({ draw() {}, [place]: place === 'legend' ? window.harness.legendRows(set) : set });
        },
      };
      const heard: string[] = [];
      chart.update({ modules: [again], onChange: ({ scale }) => heard.push(scale) });
      const frame = () => new Promise(requestAnimationFrame);
      // It is set in the first frame, so the second one has it.
      await frame();
      const rows: (string | null)[][] = [];
      const last = window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!;
      for (let i = 1; i < 5; i++) {
        feed.emit({ ...last, close: last.close - i / 100 });
        for (let n = 0; n < 3; n++) {
          await frame();
          rows.push([...box.querySelectorAll('[data-part=legend-row]')].map((row) => row.textContent));
        }
      }
      return { rows, heard: [...new Set(heard)], state: chart.state.scale };
    }, place);
    expect(seen).toEqual({ rows: Array(12).fill(['Log']), heard: ['logarithmic'], state: 'logarithmic' });
    expect(await told(page)).toEqual(['Log']);
  });
}

test('another type in the middle of a frame takes only its own name away', async ({ page }) => {
  await ready(page);
  const seen = await page.evaluate(async () => {
    const { blocks, logScale } = window.harness;
    const next = { id: 'next', name: 'Next', derived: true, layer: { draw() {} } };
    const types = blocks({ derived: true, layer: { draw: () => types.seen.chart!.setType(next) } });
    window.chart.chart.update({ modules: [logScale(), types] });
    const rows: (string | null)[][] = [];
    for (let i = 0; i < 2; i++) {
      await new Promise(requestAnimationFrame);
      rows.push([...window.chart.box.querySelectorAll('[data-part=legend-row]')].map((row) => row.textContent));
    }
    return rows;
  });
  // It draws again in the same frame, because the notes need room.
  expect(seen).toEqual([
    ['Next', 'Log'],
    ['Next', 'Log'],
  ]);
});

test('legend: false and priceAxis: false: the text stays, and it is about a picture', async ({ page }) => {
  await mountLog(page, { chart: { legend: false, priceAxis: false } });
  expect(await rows(page)).toEqual(['Log']);
  const text = page.locator('[data-part=legend-row]');
  await expect(text).toBeVisible();
  await tick(page, { low: 0 });
  expect(await rows(page)).toEqual([LINEAR_FOR]);
  // None after a failure, while a symbol loads, and without bars.
  const format = (fails: boolean) =>
    page.evaluate((fails) => {
      const format = (price: number) => {
        if (fails) throw new Error('no format');
        return String(price);
      };
      window.chart.chart.update({ priceAxis: { format }, legend: {} });
    }, fails);
  await format(true);
  await nextFrame(page);
  expect(await rows(page)).toEqual([]);
  await format(false);
  await nextFrame(page);
  expect(await rows(page)).toEqual([LINEAR_FOR]);
  for (const pages of ['pending', []] as const) {
    await page.evaluate((pages) => {
      const { feed, chart } = window.chart;
      feed.pages = [pages === 'pending' ? new Promise(() => {}) : []];
      chart.update({ symbol: pages === 'pending' ? 'MSFT' : 'TSLA' });
    }, pages);
    await expect(page.locator('[data-part=message]')).toContainText(pages === 'pending' ? 'Loading' : 'No data');
    await nextFrame(page);
    expect([await rows(page), await scale(page)]).toEqual([[], 'logarithmic']);
  }
});

for (const width of [1280, 390]) {
  for (const locale of ['en', 'pl']) {
    test(`a type and a scale: the type, then Log, under the prices: ${width} px, ${locale}`, async ({ page }) => {
      await open(page);
      await page.evaluate(
        ({ width, locale }) => {
          const { mount, blocks, indicators, sma, logScale, language, pl } = window.harness;
          const modules = [
            language(locale === 'pl' ? { ...pl, texts: { ...pl.texts, Blocks: 'Klocki' } } : { locale }),
            indicators({ available: [sma], initial: [{ id: 'sma' }] }),
            logScale(),
            blocks({ derived: true, range: { min: 20, max: 500 } }),
          ];
          window.chart = mount({ width, chart: { modules } });
        },
        { width, locale },
      );
      await expect
        .poll(() => rows(page))
        .toEqual([locale === 'pl' ? 'Klocki' : 'Blocks', 'Log', expect.stringMatching(/^SMA/)]);
      const parts = [page.locator('[data-part=legend]'), ...(await page.locator('[data-part=legend-row]').all())];
      const boxes = await Promise.all(parts.map(async (part) => (await part.boundingBox())!));
      for (const [i, box] of boxes.entries()) {
        await expect(parts[i]!).toBeVisible();
        if (i) expect(box.y).toBeGreaterThanOrEqual(boxes[i - 1]!.y + boxes[i - 1]!.height);
      }
      // What the type wants has a margin that is a share of the height, and room for the legend.
      const { min, max } = (await shown(page)).range;
      expect(min).toBeCloseTo(20 / 25 ** 0.1, 9);
      expect(max).toBeGreaterThan(500 * 25 ** 0.1);
    });
  }
}

test('a range by hand stays through both switches, one below 0 fits again', async ({ page }) => {
  await mountLog(page);
  const automatic = (await shown(page)).range;
  const scaled = (min: number, max: number) =>
    page.evaluate(
      (range) => {
        const { viewState } = window.chart.chart as unknown as { viewState: { manualRange: unknown } };
        viewState.manualRange = range;
        window.scales.seen.chart!.redraw();
      },
      { min, max },
    );
  /** Linear or not, and the range by hand and the one that is drawn. */
  const after = async (logarithmic: boolean) => {
    await page.evaluate((logarithmic) => {
      if (logarithmic) window.chart.chart.update({ modules: [(window.scales = window.harness.logScale())] });
      else window.scales.set({});
    }, logarithmic);
    const { manual, range } = await shown(page);
    expect(await scale(page)).toBe(logarithmic ? 'logarithmic' : 'linear');
    return { manual, range };
  };
  const own = { min: 80, max: 120 };
  await scaled(80, 120);
  expect(await after(false)).toEqual({ manual: own, range: own });
  expect(await after(true)).toEqual({ manual: own, range: own });
  await after(false);
  await scaled(-10, 120);
  expect((await shown(page)).range).toEqual({ min: -10, max: 120 });
  expect(await after(true)).toEqual({ manual: null, range: automatic });
  expect((await after(false)).manual).toBeNull();
});

test('a last price at or below 0 out of view: Log, and its tag at the lower edge says it', async ({ page }) => {
  await recordTexts(page);
  await mountLog(page, { pages: [daysAt(Array.from({ length: 200 }, (_, i) => (i === 199 ? -36.98 : 20 + (i % 7))))] });
  expect(await rows(page)).toEqual([LINEAR_FOR]);
  await control(page, 'panBy', 300, 0);
  expect(await rows(page)).toEqual(['Log']);
  expect(await lowestTag(page)).toEqual({ color: [255, 255, 255], text: '-36.98' });
});

test('a lower band below 0 has a gap, and Log stays', async ({ page }) => {
  await recordTexts(page);
  await mountLog(page, { pages: [daysAt(Array.from({ length: 120 }, (_, i) => 4 + (i % 7)))] });
  await page.evaluate(() => {
    const layer: Layer = {
      range: () => ({ min: -5, max: 5 }),
      draw(painter, { from, to, x, y }) {
        const values = Array.from({ length: to - from + 1 }, (_, i) => (i % 2 ? -5 : 5));
        // Level pieces, or there would be none between two points that have a place.
        for (const [i, value] of values.entries())
          painter.line([x(from + i), y(value), x(from + i) + 4, y(value)], 2, '#ffff00');
        painter.axisLabel(-5, 'below', '#ffff00');
        painter.axisLabel(5, 'above', '#ffff00');
      },
    };
    (window as unknown as { texts: unknown[] }).texts.length = 0;
    window.chart.chart.update({ modules: [window.scales, window.harness.panesModule([{ layers: [layer] }])] });
  });
  await nextFrame(page);
  expect(await colored(page, '#ffff00')).toBeGreaterThan(100);
  const texts = await page.evaluate(() =>
    (window as unknown as { texts: { text: string }[] }).texts.map(({ text }) => text),
  );
  expect([texts.includes('above'), texts.includes('below')]).toEqual([true, false]);
  expect([await rows(page), await scale(page)]).toEqual([['Log'], 'logarithmic']);
  const { min } = (await shown(page)).range;
  expect(min).toBeGreaterThan(3);
  expect(min).toBeLessThan(5);
});

test('the module leaves: the picture is the one before it', async ({ page }) => {
  await ready(page);
  const before = await picture(page);
  await page.evaluate(() => window.chart.chart.update({ modules: [window.harness.logScale()] }));
  await nextFrame(page);
  expect((await picture(page)) === before).toBe(false);
  await page.evaluate(() => window.chart.chart.update({ modules: [] }));
  await nextFrame(page);
  expect((await picture(page)) === before).toBe(true);
  expect([await rows(page), await scale(page)]).toEqual([[], 'linear']);
});

test('a layer that asks for the price at NaN and at y = -1e9 takes nothing away', async ({ page }) => {
  await mountLog(page);
  const asked = await page.evaluate(async () => {
    let asked: number[] = [];
    const layer: Layer = {
      draw: (_painter, { value, y }) => void (asked = [value(NaN), value(-1e9), y(NaN), y(0), y(-5), y(Infinity)]),
    };
    window.chart.chart.update({ modules: [window.scales, window.harness.panesModule([{ layers: [layer] }])] });
    await new Promise(requestAnimationFrame);
    return asked;
  });
  expect(asked).toEqual([NaN, Infinity, NaN, NaN, NaN, NaN]);
  expect([await scale(page), await errors(page), await rows(page)]).toEqual(['logarithmic', [], ['Log']]);
});

test('without WebGL2: the state has the chosen scale, no text', async ({ page }) => {
  await noWebGl(page);
  await open(page);
  const scales = await page.evaluate(() => {
    window.scales = window.harness.logScale();
    window.chart = window.harness.mount({ chart: { modules: [window.scales] } });
    const { chart } = window.chart;
    const before = chart.state.scale;
    window.scales.set(null);
    return [before, chart.state.scale];
  });
  expect(scales).toEqual(['logarithmic', 'linear']);
  await page.evaluate(() => window.chart.chart.update({ modules: [(window.scales = window.harness.logScale())] }));
  await nextFrame(page);
  expect([await rows(page), await scale(page)]).toEqual([[], 'logarithmic']);
});

// Type and scale go the same way into the state.
test('a chart that draws nothing any more says what is chosen', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const { mount, blocks, logScale, generateBars } = window.harness;
    window.types = blocks();
    window.scales = logScale();
    window.heard = [];
    const chart = {
      modules: [window.types, window.scales],
      onChange: ({ status, chartType, scale }: { status: string; chartType: string; scale: string }) =>
        window.heard.push(`${status} ${chartType} ${scale}`),
    };
    // Linear for a price below 0, so the scale that is drawn is not the chosen one.
    const low = generateBars(120, { step: 86_400_000 }).map((bar) => ({ ...bar, low: -1 }));
    window.chart = mount({ pages: [low], chart });
  });
  await expect.poll(() => colored(page, '#00ffff')).toBeGreaterThan(0);
  const now = () =>
    page.evaluate(() => {
      const { chartType, scale } = window.chart.chart.state;
      return { heard: window.heard.splice(0), state: `${chartType} ${scale}` };
    });
  const reload = (count: number) =>
    page.evaluate((count) => {
      const { feed, chart } = window.chart;
      feed.pages = [window.harness.generateBars(count, { step: 86_400_000 })];
      chart.reload();
    }, count);
  expect((await now()).state).toBe('blocks linear');

  await reload(0);
  await expect.poll(() => page.evaluate(() => window.chart.chart.state.status)).toBe('empty');
  await nextFrame(page);
  const empty = await now();
  expect(empty.state).toBe('blocks logarithmic');
  expect(empty.heard.at(-1)).toBe('empty blocks logarithmic');
  await page.evaluate(() => {
    window.types.seen.chart!.setType(null);
    window.scales.set(null);
  });
  expect(await now()).toEqual({
    heard: ['empty candles logarithmic', 'empty candles linear'],
    state: 'candles linear',
  });
  await page.evaluate(() => window.types.seen.chart!.setType({ id: 'next', name: 'Next', layer: { draw() {} } }));
  await reload(120);
  await expect.poll(() => page.evaluate(() => window.chart.chart.state.live)).toBe(true);
  await nextFrame(page);
  // Nobody hears of the type that was drawn before.
  const { heard, state } = await now();
  expect([new Set(heard.map((each) => each.split(' ')[1])), state]).toEqual([new Set(['next']), 'next linear']);

  // A format that throws takes the picture away too.
  await page.evaluate(() => {
    window.types.seen.chart!.setType(null);
    window.chart.chart.update({
      priceAxis: {
        format() {
          throw new Error('no format');
        },
      },
    });
    window.types.seen.chart!.setType({ id: 'late', name: 'Late', layer: { draw() {} } });
  });
  await nextFrame(page);
  expect(await now()).toEqual({ heard: ['ready late linear'], state: 'late linear' });
});
