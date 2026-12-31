// A logarithm of somebody else that does not work: no chart without prices, and none at a wrong place.
import { expect, test } from '@playwright/test';
import type { Drawn } from '../../src/chart/pane-frame.ts';
import type { Logarithm } from '../../src/module-types.ts';
import { colored, control, nextFrame, recordTexts } from './chart-setup.ts';
import { heightOf } from './hits-setup.ts';
import { layout, ready, shown } from './input-setup.ts';
import { errors, rows } from './modules-setup.ts';
import { scale, tick, told } from './scale-setup.ts';

for (const name of ['to', 'from', 'ticks'] as const) {
  for (const first of [true, false]) {
    test(`a logarithm that throws in ${name}${first ? ' at once' : ', later and under a crosshair'}: linear, and one report`, async ({
      page,
    }) => {
      await recordTexts(page);
      await ready(page);
      await page.evaluate(
        ({ name, first }) => {
          const { chart } = window.chart;
          const { indicators, rsi, logScale } = window.harness;
          let fails = first;
          const own: Logarithm = {
            to: Math.log,
            from: Math.exp,
            ticks: ({ min, max }) => [Math.ceil(min), Math.floor(max)],
          };
          const usual: (...given: never[]) => unknown = own[name];
          const shaky = (...given: never[]) => {
            if (fails) {
              throw new Error('boom');
            }
            return usual(...given);
          };
          window.told = [];
          Object.assign(window, { fail: () => (fails = true) });
          chart.update({
            modules: [indicators({ available: [rsi], initial: [{ id: 'rsi' }] }), logScale({ ...own, [name]: shaky })],
            onChange: ({ scale }) => window.told.push(scale),
          });
        },
        { name, first },
      );
      await nextFrame(page);
      if (!first) {
        expect(await rows(page)).toEqual(['Log', expect.stringMatching(/^RSI/)]);
        await page.evaluate(() => (window as unknown as { fail(): void }).fail());
        await control(page, 'setCrosshair', { x: 300, y: 100 });
        await tick(page, {});
        await control(page, 'setCrosshair', null);
      }
      expect(await rows(page)).toEqual(['scales: error', expect.stringMatching(/^RSI/)]);
      expect(await errors(page)).toEqual(['module-failed Module "scales" failed: boom']);
      expect(await told(page)).toEqual(first ? [] : ['logarithmic', 'linear']);
      expect(await scale(page)).toBe('linear');
      const texts = await page.evaluate(() =>
        (window as unknown as { texts: { text: string }[] }).texts.map(({ text }) => text),
      );
      expect(texts.filter((text) => text.includes('NaN'))).toEqual([]);
      const { range } = await shown(page);
      const middle = await heightOf(page, (range.min + range.max) / 2);
      expect(middle).toBeCloseTo((await layout(page)).panes[0]!.height / 2, 6);
      expect(await colored(page, '#00ff00')).toBeGreaterThan(100);
    });
  }
}

test('a logarithm that fails while another module draws: that module stays, and this frame has the candles too', async ({
  page,
}) => {
  await ready(page);
  const inFrame = await page.evaluate(async () => {
    const { harness } = window;
    const { chart, canvas } = window.chart;
    const to = (price: number) => {
      if (price === 7) {
        throw new Error('boom');
      }
      return Math.log(price);
    };
    const asks = harness.study('asks', { layer: { order: 'below', draw: (_painter, { y }) => void y(7) } });
    chart.update({ modules: [harness.logScale({ to, from: Math.exp, ticks: () => [] }), asks], lastPrice: false });
    await new Promise(requestAnimationFrame);
    const candles = ['#00ff00', '#ff0000'].map((color) => harness.count(canvas('base'), color) > 100);
    return [...candles, chart.state.scale, window.chart.box.textContent!.includes('Log')];
  });
  expect(inFrame).toEqual([true, true, 'linear', false]);
  await nextFrame(page);
  expect(await rows(page)).toEqual(['scales: error', expect.stringMatching(/^asks/)]);
  expect(await errors(page)).toEqual(['module-failed Module "scales" failed: boom']);
  expect(await colored(page, '#00ff00')).toBeGreaterThan(100);
});

test('the page answers each failure with another module: the chart is drawn without them, linear, and says so', async ({
  page,
}) => {
  await ready(page);
  const seen = await page.evaluate(async () => {
    const { chart, canvas } = window.chart;
    const { harness } = window;
    const draw = () => {
      throw new Error('boom');
    };
    const modules = () => [harness.logScale(), harness.blocks({ derived: true, layer: { draw } })];
    const told: string[] = [];
    chart.update({
      modules: modules(),
      onError: () => chart.update({ modules: modules() }),
      onChange: ({ scale }) => told.push(scale),
    });
    await new Promise(requestAnimationFrame);
    const { drawn } = (chart as unknown as { picture: { drawn: Drawn } }).picture;
    const seen = {
      told,
      scale: chart.state.scale,
      logarithm: drawn.layout.scale.logarithm,
      green: harness.count(canvas('base'), '#00ff00') > 100,
      rows: [...window.chart.box.querySelectorAll('[data-part=legend-row]')].map((row) => row.textContent),
    };
    chart.update({ modules: [], onError: () => {} });
    return seen;
  });
  expect(seen).toEqual({ told: [], scale: 'linear', logarithm: null, green: true, rows: [] });
});

for (const name of ['to', 'from', 'ticks', 'to for one price'] as const) {
  test(`the page answers each logarithm that fails in ${name} with another one: every frame has all candles, linear`, async ({
    page,
  }) => {
    await ready(page);
    const before = await colored(page, '#00ff00');
    const seen = await page.evaluate(async (name) => {
      const { chart, canvas } = window.chart;
      const { harness } = window;
      const { drawn } = (chart as unknown as { picture: { drawn: Drawn } }).picture;
      const { from } = drawn.layout.visible!;
      const { close } = harness.generateBars(120, { step: 86_400_000 })[from + 1]!;
      const check = (own: string, price?: number) => {
        if (own === name || (own === 'to' && name === 'to for one price' && price === close)) {
          throw new Error('boom');
        }
      };
      const broken = () =>
        harness.logScale({
          to: (price) => (check('to', price), Math.log(price)),
          from: (place) => (check('from'), Math.exp(place)),
          ticks: () => (check('ticks'), []),
        });
      let failures = 0;
      const onError = () => {
        failures++;
        chart.update({ modules: [broken()] });
      };
      chart.update({ modules: [broken()], onError });
      const frames: { green: number; scale: string }[] = [];
      for (let i = 0; i < 10; i++) {
        await new Promise(requestAnimationFrame);
        frames.push({ green: harness.count(canvas('base'), '#00ff00'), scale: chart.state.scale });
      }
      chart.update({ modules: [], onError: () => {} });
      return { frames, failures };
    }, name);
    expect(seen.failures).toBeGreaterThan(9);
    expect(seen.frames).toEqual(Array(10).fill({ green: before, scale: 'linear' }));
  });
}
