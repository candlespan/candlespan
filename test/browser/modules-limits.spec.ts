// What a module must not be able to do to the chart.
import { expect, test } from '@playwright/test';
import type { ChartModule } from '../../src/module-types.ts';
import type { Bar, ChartState } from '../../src/types.ts';
import { colored, expectCandles, mount, nextFrame, recordTexts } from './chart-setup.ts';
import { errors, rows } from './modules-setup.ts';

test('a module cannot change the chart through what it is given', async ({ page }) => {
  await recordTexts(page);
  await mount(page);
  await expectCandles(page);
  const seen = await page.evaluate(async () => {
    const { chart, harness } = window;
    const tried = new Set<string>();
    const write = (name: string, target: object, changes: object) => {
      tried.add(name);
      try {
        Object.assign(target, changes);
      } catch {}
    };
    const writeState = (from: string, state: ChartState) => {
      if (state.info) {
        write(`${from} info`, state.info, { tickSize: 1, name: 'OTHER', timezone: 'Asia/Tokyo' });
      }
      if (state.info) {
        write(`${from} intervals`, state.info.intervals, ['5m']);
      }
      write(`${from} theme`, state.theme, { text: '#ff00ff' });
      write(`${from} language`, state.language, { locale: 'de' });
      write(`${from} state`, state, { symbol: 'OTHER' });
    };
    const module = harness.study('bold', {
      attach: ({ watch }) => watch((state) => writeState('watch', state)),
      layer: {
        update: ({ symbol }) => write('update symbol', symbol, { tickSize: 1, name: 'OTHER' }),
        draw: (_, { theme }) => write('draw theme', theme, { text: '#ff00ff' }),
        legend: () => null,
      },
    });
    const states: ChartState[] = [];
    chart.chart.update({
      modules: [module],
      onChange: (state) => {
        writeState('onChange', state);
        states.push(state);
      },
    });
    chart.feed.pages = [harness.generateBars(120, { step: 86_400_000 })];
    chart.chart.reload();
    while (states.length < 2) {
      await new Promise(requestAnimationFrame);
    }
    await new Promise(requestAnimationFrame);
    const { texts } = window as unknown as { texts: { text: string }[] };
    const { symbol, info, theme, language } = states.at(-1)!;
    return {
      tried: tried.size,
      legend: chart.box
        .querySelector('[data-part=legend]')!
        .textContent!.replace(/[\d.]+/g, (price) => `${price.split('.')[1]?.length}`),
      axis: texts.at(-1)!.text.split('.')[1]!.length,
      state: [symbol, info!.tickSize, info!.name, info!.intervals.join(), theme.text, language.locale],
      feed: chart.feed.info.tickSize,
    };
  });
  expect(seen).toMatchObject({
    tried: 12,
    axis: 2,
    state: ['AAPL', 0.01, 'AAPL', '1m,1h,1D', '#ffffff', 'en-US'],
    feed: 0.01,
  });
  expect(seen.legend).toContain('Close\u00a02');
  expect(seen.legend).toContain('AAPL');
});

for (const outer of ['its container', 'the body', 'the host of its shadow root'] as const) {
  for (const lazy of [false, true]) {
    test(`a module that adds ${outer}${lazy ? ', loaded later,' : ''} fails, and the candles stay`, async ({
      page,
    }) => {
      const thrown: string[] = [];
      page.on('pageerror', (error) => thrown.push(String(error)));
      await mount(page);
      await expectCandles(page);
      await page.evaluate(
        async ({ outer, lazy }) => {
          const { box, chart } = window.chart;
          const host = document.body.appendChild(document.createElement('div'));
          if (outer === 'the host of its shadow root') {
            host.attachShadow({ mode: 'closed' }).append(box);
          }
          const element = { 'its container': box, 'the body': document.body, 'the host of its shadow root': host }[
            outer
          ];
          const module = window.harness.study('bad', { element });
          const good = window.harness.study('good', { element: document.createElement('input') });
          chart.update({ modules: [lazy ? () => Promise.resolve(module) : module, good] });
        },
        { outer, lazy },
      );
      await nextFrame(page);
      expect(await errors(page)).toEqual([
        'module-failed Module "bad" failed: An element cannot contain the chart it is added to',
      ]);
      expect(await rows(page)).toEqual(['bad: error', expect.stringMatching(/^good\d/)]);
      expect(await colored(page, '#00ff00')).toBeGreaterThan(0);
      expect(thrown).toEqual([]);
    });
  }
}

test('a range that throws only when it is read: the module fails, and the candles stay', async ({ page }) => {
  await mount(page);
  await expectCandles(page);
  await page.evaluate(() => {
    let prices: number[] | undefined;
    // What the broker has for this symbol. There is nothing yet for a new one.
    const extent = {
      get min() {
        return Math.min(...prices!);
      },
      get max() {
        return Math.max(...prices!);
      },
    };
    const orders = window.harness.study('orders', {
      attach: ({ watch }) => watch(({ symbol }) => (prices = symbol === 'AAPL' ? [99, 103] : undefined)),
      layer: { range: () => extent },
    });
    window.chart.chart.update({ modules: [orders] });
  });
  await nextFrame(page);
  expect(await rows(page)).toEqual([expect.stringMatching(/^orders\d/)]);
  await page.evaluate(() => {
    window.chart.feed.pages = [window.harness.generateBars(120, { step: 86_400_000 })];
    window.chart.chart.update({ symbol: 'MSFT' });
  });
  await expect.poll(() => rows(page)).toEqual(['orders: error']);
  expect(await errors(page)).toEqual([expect.stringContaining('module-failed Module "orders" failed: ')]);
  expect(await colored(page, '#00ff00')).toBeGreaterThan(0);
  await expect(page.locator('[data-part=legend]')).toContainText(/Close\u00a0\d+\.\d\d$/);
});

test('an indicator whose async update fails does not keep the value of the symbol before', async ({ page }) => {
  await mount(page);
  await expectCandles(page);
  await page.evaluate(() => {
    const { legendRows } = window.harness;
    const averageOf = async (bars: readonly Bar[], symbol: string) => {
      await new Promise((resolve) => setTimeout(resolve, 20)); // as from a worker
      if (symbol === 'MSFT') {
        throw new Error('worker gone');
      }
      return bars.reduce((sum, { close }) => sum + close, 0) / bars.length;
    };
    const average: ChartModule = {
      name: 'average',
      attach({ main, redraw }) {
        let value = 0;
        main.addLayer({
          async update({ bars, symbol }) {
            value = await averageOf(bars, symbol.id);
            redraw();
          },
          draw() {},
          legend: legendRows(() => ({ label: 'average', values: [{ text: main.format(value), color: '#fff' }] })),
        });
      },
    };
    window.chart.chart.update({ modules: [average] });
  });
  await expect.poll(() => rows(page)).toEqual([expect.stringMatching(/^average10\d\.\d\d$/)]);
  await page.evaluate(() => {
    const { feed, chart } = window.chart;
    feed.info = { ...feed.info, id: 'MSFT', name: 'Microsoft' };
    feed.pages = [window.harness.generateBars(120, { step: 86_400_000 })];
    chart.update({ symbol: 'MSFT' });
  });
  await expect(page.locator('[data-part=legend]')).toContainText('Microsoft');
  await expect.poll(() => rows(page)).toEqual(['average: error']);
  expect(await errors(page)).toEqual(['module-failed Module "average" failed: worker gone']);
});

test('a layer that throws what cannot even be asked for its class: the module fails, and the candles stay', async ({
  page,
}) => {
  await mount(page);
  await expectCandles(page);
  await page.evaluate(() => {
    const { proxy, revoke } = Proxy.revocable({}, {});
    revoke();
    const draw = () => {
      throw proxy;
    };
    window.chart.chart.update({ modules: [window.harness.study('bad', { layer: { draw } })] });
  });
  await nextFrame(page);
  expect(await rows(page)).toEqual(['bad: error']);
  expect(await errors(page)).toEqual(['module-failed Module "bad" failed: unknown reason']);
  expect(await colored(page, '#00ff00')).toBeGreaterThan(0);
});

test('a module cannot move the lines of the others through its frame', async ({ page }) => {
  await mount(page);
  await expectCandles(page);
  const { alone, after } = await page.evaluate(async () => {
    const { chart, harness } = window;
    const seen: number[] = [];
    const line = harness.study('line', { layer: { draw: (_, { y }) => void seen.push(y(104)) } });
    // It compiles, because `y` is a method.
    const snap = harness.study('snap', {
      layer: {
        draw(_, frame) {
          'use strict';
          const { y } = frame;
          frame.y = (value) => Math.round(y(value) / 100) * 100;
        },
      },
    });
    const draw = async (modules: ChartModule[]) => {
      chart.chart.update({ modules });
      for (let i = 0; i < 2; i++) {
        await new Promise(requestAnimationFrame);
      }
      return seen.at(-1);
    };
    return { alone: await draw([line]), after: await draw([snap, line]) };
  });
  expect(after).toBe(alone);
  expect(await rows(page)).toEqual(['snap: error', expect.stringMatching(/^line\d/)]);
});
