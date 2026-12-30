// Something of a module in the place of the candles: what is drawn, and that no number is another one because of it.
import { expect, test, type Page } from '@playwright/test';
import type { Layer, ModuleChart } from '../../src/module-types.ts';
import type { BlocksOptions } from '../helpers/blocks.ts';
import { colored, control, expectCandles, mount, nextFrame, noWebGl, open, recordTexts } from './chart-setup.ts';
import { layout, move, ready } from './input-setup.ts';
import { errors, picture, rows } from './modules-setup.ts';

declare global {
  interface Window {
    types: ReturnType<Window['harness']['blocks']>;
    heard: string[]; // the type in every report of the state
  }
}

const CYAN = '#00ffff';

/** A chart with a type, or with candles. */
async function mountType(
  page: Page,
  type: Omit<BlocksOptions, 'layer'> | null,
  options: Parameters<typeof mount>[1] = {},
): Promise<void> {
  await open(page);
  await page.evaluate(
    ({ type, options }) => {
      const { mount, blocks, indicators, rsi, volume } = window.harness;
      const modules = [
        indicators({ available: [rsi], initial: [{ id: 'rsi' }] }),
        volume(),
        ...(type ? [blocks(type)] : []),
      ];
      window.chart = mount({ ...options, chart: { modules, ...options.chart } });
    },
    { type, options },
  );
  await expect.poll(() => page.evaluate(() => window.chart.chart.state.status)).toBe('ready');
  await nextFrame(page);
}

const chartType = (page: Page) => page.evaluate(() => window.chart.chart.state.chartType);

test('the type stands there and the candles do not', async ({ page }) => {
  // Without the line of the last price, which has the color of a candle.
  await mountType(page, {}, { chart: { lastPrice: false } });
  expect(await colored(page, CYAN)).toBeGreaterThan(500);
  expect([await colored(page, '#00ff00'), await colored(page, '#ff0000')]).toEqual([0, 0]);
  expect(await chartType(page)).toBe('blocks');
  await mountType(page, null, { chart: { lastPrice: false } });
  expect(Math.min(await colored(page, '#00ff00'), await colored(page, '#ff0000'))).toBeGreaterThan(100);
  expect(await chartType(page)).toBe('candles');
});

test('a type can ask for older bars and has a row, as a layer', async ({ page }) => {
  await ready(page);
  const history = await page.evaluate(async () => {
    const { chart } = window.chart;
    const { blocks, study } = window.harness;
    const layer: { history: number; legend: (index: number) => { label: string; values: [] } } = {
      history: 64,
      legend: (index) => ({ label: `Bar ${index}`, values: [] }),
    };
    chart.update({ modules: [study('SMA', { layer: { history: 20 } }), blocks({ derived: true, layer })] });
    await new Promise(requestAnimationFrame);
    return (chart as unknown as { picture: { older: { history: number } } }).picture.older.history;
  });
  expect(history).toBe(64);
  expect(await rows(page)).toEqual(['Blocks', 'Bar 119', expect.stringMatching(/^SMA/)]);
});

test('a layer with front lies on the type, one with below under it, and its own order and hit do not count', async ({
  page,
}) => {
  await ready(page);
  const seen = await page.evaluate(async () => {
    const { chart, canvas } = window.chart;
    const { harness } = window;
    const hit = () => ({ distance: 0, press() {} });
    const cyan = async (...orders: ('front' | 'above' | 'below')[]) => {
      const over = (order: (typeof orders)[number]) =>
        harness.panesModule(
          [{ layers: [{ order, draw: (painter, { width, height }) => painter.rect(0, 0, width, height, '#404040') }] }],
          order,
        );
      window.types = harness.blocks({ layer: { order: 'front', hit } });
      // In front of the type in the list.
      chart.update({ modules: [...orders.map(over), window.types] });
      await new Promise(requestAnimationFrame);
      return harness.count(canvas('base'), '#00ffff');
    };
    return { alone: await cyan(), below: await cyan('below'), above: await cyan('above'), front: await cyan('front') };
  });
  expect(seen.alone).toBeGreaterThan(500);
  expect(seen).toEqual({ alone: seen.alone, below: seen.alone, above: 0, front: 0 });
  await move(page, 300, 200);
  expect(await page.locator('[role=group]').evaluate((root) => root.style.cursor)).not.toBe('pointer');
});

for (const deviceScaleFactor of [1, 1.5, 2]) {
  test.describe(`${deviceScaleFactor} pixels of the screen per pixel`, () => {
    test.use({ deviceScaleFactor });

    test('candles from a type look like ours', async ({ page }) => {
      await open(page);
      for (const wicks of [true, false]) {
        for (const barWidth of [2, 8, 13]) {
          const pictures = await page.evaluate(
            async ({ wicks, barWidth }) => {
              const { mount, blocks, count } = window.harness;
              const chart = { candles: { wicks, hollow: false }, view: { barWidth } };
              const charts = [mount({ chart }), mount({ chart: { ...chart, modules: [blocks({ like: 'candles' })] } })];
              while (charts.some(({ canvas }) => !count(canvas('base'), '#00ff00')))
                await new Promise(requestAnimationFrame);
              await new Promise(requestAnimationFrame);
              return charts.map(({ box, canvas, chart }) => {
                const picture = canvas('base').toDataURL();
                chart.destroy();
                box.remove();
                return { picture, type: chart.state.chartType };
              });
            },
            { wicks, barWidth },
          );
          expect(pictures.map(({ type }) => type)).toEqual(['candles', 'blocks']);
          expect(pictures[0]!.picture === pictures[1]!.picture, `wicks ${wicks}, ${barWidth} px per bar`).toBe(true);
        }
      }
    });
  });
}

test('a type changes no number', async ({ page }) => {
  await recordTexts(page);
  /** Every number that the chart shows, without and with a crosshair, and the picture of the axes. */
  const numbers = async (type: BlocksOptions | null) => {
    await mountType(page, type, { bars: 300 });
    const read = () =>
      page.evaluate(() => ({
        legend: window.chart.box.querySelector('[data-part=legend]')!.textContent,
        name: window.chart.box.querySelector('[role=group]')!.getAttribute('aria-label'),
        rows: [...window.chart.box.querySelectorAll('[data-part=legend-row]')].map((row) => row.textContent),
      }));
    // Without a crosshair the tag of the last price is the last text of a frame.
    const tag = await page.evaluate(() => (window as unknown as { texts: { text: string }[] }).texts.at(-1)!.text);
    const before = { ...(await read()), tag };
    const { panes } = await layout(page);
    const overlays = [await page.evaluate(() => window.chart.canvas('overlay').toDataURL())];
    await control(page, 'setCrosshair', { x: 300, y: 100 });
    overlays.push(await page.evaluate(() => window.chart.canvas('overlay').toDataURL()));
    return { seen: { before, under: await read() }, panes, overlays };
  };
  const candles = await numbers(null);
  expect(candles.seen.before.legend).toContain(`Close\u00a0${candles.seen.before.tag}`);
  expect(candles.seen.before.name).toContain(candles.seen.before.tag);
  expect(candles.seen.before.rows).toHaveLength(2);
  for (const each of ['legend', 'rows'] as const)
    expect(candles.seen.under[each]).not.toEqual(candles.seen.before[each]);

  expect(await numbers({})).toEqual(candles);
  const wide = await numbers({ range: { min: 50, max: 200 } });
  expect(wide.seen).toEqual(candles.seen);
  // And nothing of another pane.
  expect(wide.panes[1]).toEqual(candles.panes[1]);
  const { min, max } = wide.panes[0]!.range!;
  expect(min).toBe(35);
  // And room for the legend.
  expect(max).toBeGreaterThan(215);
});

for (const first of [true, false]) {
  test(`a type that throws ${first ? 'at once' : 'later'}: the candles stand there in the same frame`, async ({
    page,
  }) => {
    await ready(page);
    const candles = await picture(page);
    const seen = await page.evaluate(async (first) => {
      const { chart, canvas } = window.chart;
      const { blocks, count, indicators, rsi } = window.harness;
      const reported: string[] = [];
      const heard: string[] = [];
      let fails = first;
      const layer: Layer = {
        draw(painter) {
          painter.rect(0, 0, 100, 100, '#00ffff');
          if (fails) throw new Error('boom');
        },
      };
      const types = blocks({ derived: true, layer });
      chart.update({
        modules: [indicators({ available: [rsi], initial: [{ id: 'rsi' }] }), types],
        onError: ({ message }) => reported.push(message),
        onChange: ({ chartType }) => heard.push(chartType),
      });
      await new Promise(requestAnimationFrame);
      if (!first) {
        fails = true;
        types.seen.chart!.redraw();
        await new Promise(requestAnimationFrame);
      }
      const base = canvas('base');
      return {
        reported,
        heard,
        cyan: count(base, '#00ffff'),
        green: count(base, '#00ff00'),
        state: chart.state.chartType,
      };
    }, first);
    expect(seen).toMatchObject({
      reported: ['Module "types" failed: boom'],
      heard: first ? [] : ['blocks', 'candles'],
      cyan: 0,
      state: 'candles',
    });
    expect(seen.green).toBeGreaterThan(100);
    expect(await rows(page)).toEqual(['types: error', expect.stringMatching(/^RSI/)]);
    await page.evaluate(() => window.chart.chart.update({ modules: [] }));
    await nextFrame(page);
    expect((await picture(page)) === candles).toBe(true);
  });
}

test('the page answers each type that throws with another one: the state says candles, as the chart shows', async ({
  page,
}) => {
  await ready(page);
  const seen = await page.evaluate(async () => {
    const { chart, canvas } = window.chart;
    const { blocks, count } = window.harness;
    const heard: string[] = [];
    const throwing = () => {
      const draw = () => {
        throw new Error('boom');
      };
      return blocks({ id: 'throwing', derived: true, layer: { draw } });
    };
    chart.update({
      modules: [blocks()],
      onError: () => chart.update({ modules: [throwing()] }),
      onChange: ({ chartType }) => heard.push(chartType),
    });
    await new Promise(requestAnimationFrame);
    chart.update({ modules: [throwing()] });
    await new Promise(requestAnimationFrame);
    const base = canvas('base');
    const seen = {
      heard: [...heard],
      cyan: count(base, '#00ffff'),
      green: count(base, '#00ff00'),
      state: chart.state.chartType,
    };
    chart.update({ modules: [], onError: () => {} });
    return seen;
  });
  expect(seen).toMatchObject({ heard: ['blocks', 'candles'], cyan: 0, state: 'candles' });
  expect(seen.green).toBeGreaterThan(100);
});

for (const place of ['draw', 'legend'] as const) {
  for (const first of [true, false]) {
    test(`setType(null) from ${place}${first ? ' of the first frame' : ''}: the next frame has the candles`, async ({
      page,
    }) => {
      await ready(page);
      const candles = await picture(page);
      await page.evaluate(
        ({ place, first }) => {
          window.chart.chart.destroy();
          window.chart.box.remove();
          window.heard = [];
          let goes = first;
          const leave = () => {
            if (goes) window.types.seen.chart!.setType(null);
            return null;
          };
          window.types = window.harness.blocks({ derived: true, layer: { [place]: leave } });
          const chart = {
            modules: [window.types],
            onChange: (state: { chartType: string }) => window.heard.push(state.chartType),
          };
          window.chart = window.harness.mount({ chart });
          Object.assign(window, { go: () => (goes = true) });
        },
        { place, first },
      );
      if (!first) {
        await expect.poll(() => rows(page)).toEqual(['Blocks']);
        const left = await page.evaluate(async () => {
          window.heard = [];
          (window as unknown as { go(): void }).go();
          window.types.seen.chart!.redraw();
          await new Promise(requestAnimationFrame);
          return [...window.chart.box.querySelectorAll('[data-part=legend-row]')].map((row) => row.textContent);
        });
        // Already the frame in which the type leaves has no name any more.
        expect(left).toEqual([]);
      }
      await expectCandles(page);
      await nextFrame(page);
      expect((await picture(page)) === candles).toBe(true);
      expect([await rows(page), await errors(page), await chartType(page)]).toEqual([[], [], 'candles']);
      // Loaded with what was chosen.
      expect(await page.evaluate(() => window.heard)).toEqual(first ? ['blocks', 'candles'] : ['candles']);
    });
  }
}

test('the state follows the frame', async ({ page }) => {
  await ready(page);
  const seen = await page.evaluate(async () => {
    const { feed, chart, canvas } = window.chart;
    const { blocks, count } = window.harness;
    const heard: unknown[] = [];
    const take = () => heard.splice(0);
    const now = () => [chart.state.status, chart.state.chartType];
    let own!: ModuleChart;
    const page = { name: 'page', attach: (chart: ModuleChart) => void (own = chart) };
    chart.update({
      modules: [page],
      onChange: ({ status, chartType }) => heard.push([status, chartType, count(canvas('base'), '#00ffff') > 0]),
    });
    const layer: Layer = { draw: (painter) => painter.rect(0, 0, 100, 100, '#00ffff') };
    own.setType({ id: 'own', name: 'Own', layer });
    const chosen = [now(), take()];
    await new Promise(requestAnimationFrame);
    const drawn = [now(), take()];
    // A symbol begins with what is chosen, and not with what the last frame of the old one had.
    own.setType(null);
    const before = now();
    feed.pages = [new Promise(() => {})];
    chart.update({ symbol: 'MSFT' });
    const loading = [before, now(), take()];
    own.setType({ id: 'again', name: 'Again', layer });
    const whileLoading = [now(), take()];
    feed.pages = [window.harness.generateBars(120)];
    chart.update({ symbol: 'TSLA' });
    while (chart.state.status !== 'ready') await new Promise((resolve) => setTimeout(resolve));
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    const loaded = [now(), take().map((each) => (each as string[])[1])];
    chart.update({ modules: [blocks()] });
    await new Promise(requestAnimationFrame);
    const replaced = [now(), take()];
    chart.update({ modules: [] });
    const left = now();
    await new Promise(requestAnimationFrame);
    return { chosen, drawn, loading, whileLoading, loaded, replaced, left: [left, now(), take()] };
  });
  expect(seen).toEqual({
    chosen: [['ready', 'candles'], []],
    drawn: [['ready', 'own'], [['ready', 'own', true]]],
    loading: [['ready', 'own'], ['loading', 'candles'], [['loading', 'candles', false]]],
    whileLoading: [['loading', 'again'], [['loading', 'again', false]]],
    loaded: [
      ['ready', 'again'],
      ['again', 'again'],
    ],
    replaced: [['ready', 'blocks'], [['ready', 'blocks', true]]],
    left: [['ready', 'blocks'], ['ready', 'candles'], [['ready', 'candles', false]]],
  });
});

test('createChart with a type does not call onChange for it', async ({ page }) => {
  await open(page);
  const reports = async (hasType: boolean) => {
    const first = await page.evaluate((hasType) => {
      const { mount, blocks } = window.harness;
      window.heard = [];
      const onChange = ({ status, chartType }: { status: string; chartType: string }) =>
        window.heard.push(`${status} ${chartType}`);
      window.chart = mount({ chart: { modules: hasType ? [blocks()] : [], onChange } });
      return [...window.heard, window.chart.chart.state.chartType];
    }, hasType);
    await expect.poll(() => page.evaluate(() => window.chart.chart.state.status)).toBe('ready');
    await nextFrame(page);
    return [...first, ...(await page.evaluate(() => window.heard))];
  };
  expect(await reports(false)).toEqual(['candles', 'ready candles']);
  expect(await reports(true)).toEqual(['blocks', 'ready blocks']);
});

test('the name of a derived type stands under the prices, also without a legend, and is spoken once', async ({
  page,
}) => {
  await ready(page);
  await page.evaluate(() => {
    const spoken: string[] = [];
    Object.assign(window, { spoken });
    const region = document.querySelector('[role=group] > [aria-live]:not([data-part])')!;
    new MutationObserver(() => spoken.push(region.textContent!)).observe(region, {
      childList: true,
      characterData: true,
      subtree: true,
    });
    const { blocks, language } = window.harness;
    window.types = blocks({ derived: true });
    window.chart.chart.update({ modules: [language({ locale: 'pl', texts: { Blocks: 'Klocki' } }), window.types] });
  });
  await nextFrame(page);
  expect(await rows(page)).toEqual(['Klocki']);
  const [prices, note] = [
    await page.locator('[data-part=legend]').boundingBox(),
    await page.locator('[data-part=legend-row]').boundingBox(),
  ];
  expect(note!.y).toBe(prices!.y + prices!.height);
  for (let i = 0; i < 5; i++) {
    await page.evaluate((i) => {
      const last = window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!;
      window.chart.feed.emit({ ...last, close: last.close + i / 100 });
    }, i);
    await nextFrame(page);
  }
  expect(await page.evaluate(() => (window as unknown as { spoken: string[] }).spoken)).toEqual(['Klocki']);
  await page.evaluate(() => window.chart.chart.update({ legend: false }));
  await nextFrame(page);
  expect(await rows(page)).toEqual(['Klocki']);
  // Not next to what has the prices of the bars, and not without bars.
  await page.evaluate(() => window.types.seen.chart!.setType({ id: 'plain', name: 'Plain', layer: { draw() {} } }));
  await nextFrame(page);
  expect([await rows(page), await chartType(page)]).toEqual([[], 'plain']);
  await open(page);
  await page.evaluate(
    () =>
      void (window.chart = window.harness.mount({
        pages: [[]],
        chart: { modules: [window.harness.blocks({ derived: true })] },
      })),
  );
  await expect(page.locator('[data-part=message]')).toContainText('No data');
  await nextFrame(page);
  expect([await rows(page), await chartType(page)]).toEqual([[], 'blocks']);
});

test('without WebGL2: state.chartType is the chosen one, and no name', async ({ page }) => {
  await noWebGl(page);
  await open(page);
  const types = await page.evaluate(() => {
    window.types = window.harness.blocks({ derived: true });
    window.chart = window.harness.mount({ chart: { modules: [window.types] } });
    const { chart } = window.chart;
    const before = chart.state.chartType;
    window.types.seen.chart!.setType(null);
    return [before, chart.state.chartType];
  });
  expect(types).toEqual(['blocks', 'candles']);
  await page.evaluate(() =>
    window.types.seen.chart!.setType({ id: 'b', name: 'B', derived: true, layer: { draw() {} } }),
  );
  await nextFrame(page);
  expect([await rows(page), await chartType(page)]).toEqual([[], 'b']);
});
