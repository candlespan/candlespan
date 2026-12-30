import { expect, test } from '@playwright/test';
import {
  colored,
  confirmLive,
  control,
  countFrames,
  expectCandles,
  exposeContext,
  firstHistory,
  loseContext,
  mount,
  nextFrame,
  noWebGl,
  open,
  recordTexts,
  restoreContext,
} from './chart-setup.ts';
import { errors, mountStudies, picture, rows } from './modules-setup.ts';

const YELLOW = '#ffff00';

test('an indicator and the candles come from the same bars in every frame', async ({ page }) => {
  test.slow(); // 200 frames, on a machine that may be busy
  await recordTexts(page);
  await mountStudies(page);
  await expectCandles(page);
  await confirmLive(page);
  const wrong = await page.evaluate(async () => {
    const { chart, harness, studies } = window;
    const { texts } = window as unknown as { texts: { text: string }[] };
    let last = harness.generateBars(120, { step: 86_400_000 }).at(-1)!;
    const wrong: unknown[] = [];
    for (const [tick, { close }] of harness.generateBars(200, { seed: 5 }).entries()) {
      const next = tick % 5 === 0 ? { ...last, time: last.time + 86_400_000, open: last.close } : last;
      last = { ...next, close, high: Math.max(next.open, close) + 1, low: Math.min(next.open, close) - 1 };
      chart.feed.emit(last);
      await new Promise(requestAnimationFrame);
      const row = chart.box.querySelector('[data-part=legend-row]')!.textContent;
      const legend = chart.box.querySelector('[data-part=legend]')!.textContent!;
      const price = close.toFixed(2);
      // The tag of the last price is the last text of a frame without a crosshair.
      const found = [
        studies[0]!.seen.updates.at(-1)!.last.toFixed(2),
        texts.at(-1)!.text,
        row!.slice(4),
        legend.split('Close\u00a0')[1],
      ];
      if (found.some((each) => each !== price)) wrong.push([price, ...found]);
    }
    return { wrong, mixed: studies[0]!.seen.mixed, draws: studies[0]!.seen.draws };
  });
  expect(wrong).toMatchObject({ wrong: [], mixed: 0 });
  expect(wrong.draws).toBeGreaterThanOrEqual(200);
});

test('a layer gets new bars once, and nothing for a crosshair or a drag', async ({ page }) => {
  await mountStudies(page);
  await expectCandles(page);
  await firstHistory(page);
  const updates = () => page.evaluate(() => window.studies[0]!.seen.updates.length);
  const before = await updates();
  await control(page, 'setCrosshair', { x: 300, y: 100 });
  await control(page, 'panBy', 100, 0);
  expect(await updates()).toBe(before);
  await confirmLive(page);
  await nextFrame(page);
  expect(await updates()).toBe(before + 1);
});

for (const [name, total, loaded] of [
  ['until 300 bars are left of the view', 2000, null],
  ['until history ends', 200, 200],
] as const) {
  test(`a layer with history 300 makes the chart load ${name}`, async ({ page }) => {
    await open(page);
    await page.evaluate((total) => {
      const all = window.harness.generateBars(total, { step: 86_400_000 });
      const layer = (history: number) => window.harness.study('test', { layer: { history } });
      // What is no number in one layer must not hide what the other one needs.
      window.studies = [layer(NaN), layer(300), layer(20)];
      window.chart = window.harness.mount({ pages: ['pending'], chart: { modules: window.studies } });
      window.chart.feed.getBars = async ({ before = Infinity }) => all.filter((bar) => bar.time < before).slice(-50);
      window.chart.chart.reload();
    }, total);
    await expectCandles(page);
    const state = () =>
      page.evaluate(() => {
        const { loader, picture } = window.chart.chart as unknown as {
          loader: { bars: unknown[]; complete: boolean };
          picture: { layout: { visible: { from: number } } };
        };
        return { length: loader.bars.length, complete: loader.complete, from: picture.layout.visible.from };
      });
    if (loaded) {
      await expect.poll(state).toMatchObject({ length: loaded, complete: true });
      return;
    }
    await expect.poll(async () => (await state()).from).toBeGreaterThanOrEqual(300);
    await page.waitForTimeout(200);
    // One page is 50 bars: it stops as soon as there are enough.
    expect((await state()).from).toBeLessThan(350);
  });
}

test('complete changes without new bars: update runs again', async ({ page }) => {
  await mountStudies(page);
  await expect
    .poll(() => page.evaluate(() => window.studies[0]!.seen.updates.map(({ length, complete }) => [length, complete])))
    .toEqual([
      [120, false],
      [120, true],
    ]);
});

test('update({ modules }) in one call: one frame, no blank canvas, and who stays is not attached again', async ({
  page,
}) => {
  await countFrames(page);
  await mountStudies(page, [{ name: 'a' }, { name: 'b' }]);
  await expectCandles(page);
  await firstHistory(page);
  const result = await page.evaluate(async () => {
    const { chart, harness, studies } = window;
    const [a, b] = studies as [(typeof studies)[0], (typeof studies)[0]];
    const c = harness.study('c', { own: true });
    const counter = window as unknown as { frameRequests: number };
    const before = counter.frameRequests;
    const { picture } = chart.chart as unknown as { picture: { draw(): void } };
    const draw = picture.draw.bind(picture);
    let frames = 0;
    picture.draw = () => (frames++, draw());
    chart.chart.update({ modules: [c, b] });
    const requested = counter.frameRequests - before;
    const blank = !harness.painted(chart.canvas('base'));
    for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
    const attached = [a, b, c].map(({ seen }) => [seen.attached, seen.cleaned]);
    // The same modules in another order, and in a new array.
    chart.chart.update({ modules: [b, c] });
    for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
    chart.chart.update({ modules: [b, c] });
    for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
    return { requested, blank, attached, frames, again: [b, c].map(({ seen }) => [seen.attached, seen.cleaned]) };
  });
  expect(result).toEqual({
    ...{ requested: 1, blank: false, frames: 2 },
    attached: [
      [1, 1],
      [1, 0],
      [1, 0],
    ],
    again: [
      [1, 0],
      [1, 0],
    ],
  });
  expect((await rows(page)).map((row) => row![0])).toEqual(['b', 'c']);
});

test('without modules left the page is as if there had never been one', async ({ page }) => {
  await mount(page);
  await expectCandles(page);
  await nextFrame(page);
  const html = () => page.evaluate(() => window.chart.box.innerHTML);
  const before = [await html(), await picture(page)];
  await page.evaluate(() => {
    const { chart, harness } = window;
    const element = document.createElement('input');
    chart.chart.update({ modules: [harness.study('a', { element, actions: [] }), harness.study('b', { own: true })] });
  });
  await nextFrame(page);
  expect(await html()).not.toBe(before[0]);
  await page.evaluate(() => window.chart.chart.update({ modules: undefined }));
  await nextFrame(page);
  await nextFrame(page);
  expect([await html(), await picture(page)]).toEqual(before);
});

test('a module that throws in draw: candles stay, nothing half-drawn', async ({ page }) => {
  await mountStudies(page, [{ name: 'good' }]);
  await expectCandles(page);
  await nextFrame(page);
  const before = await picture(page);
  const painted = await page.evaluate(async () => {
    const { chart, harness, studies } = window;
    const bad = harness.study('test', {
      own: true,
      layer: {
        draw(painter, { width, height }) {
          painter.rect(0, 0, width, height, '#ff00ff');
          throw new Error('boom');
        },
      },
    });
    // Below the good one, so that the half-drawn list has something before and after it.
    chart.chart.update({ modules: [bad, ...studies] });
    const seen: number[][] = [];
    for (let i = 0; i < 4; i++) {
      await new Promise(requestAnimationFrame);
      const { count } = harness;
      seen.push([count(chart.canvas('base'), '#ff00ff'), Math.sign(count(chart.canvas('base'), '#00ff00'))]);
    }
    return { seen, cleaned: bad.seen.cleaned };
  });
  expect(painted).toEqual({ seen: Array(4).fill([0, 1]), cleaned: 1 });
  expect(await picture(page)).toBe(before);
  expect(await rows(page)).toEqual(['test: error', expect.stringMatching(/^good\d/)]);
  expect(await errors(page)).toEqual(['module-failed Module "test" failed: boom']);
});

const places = [
  'order',
  'history',
  'update',
  'range',
  'draw',
  'legend',
  'format',
  'format under the crosshair',
  'watch',
  'attach',
] as const;
for (const place of places) {
  test(`a throw in ${place}: the chart stays live, with the other modules`, async ({ page }) => {
    await recordTexts(page);
    // Enough bars for the view, so that only a layer can want more.
    await mountStudies(page, [{ name: 'good' }], { bars: 300 });
    await expectCandles(page);
    await page.evaluate((place) => {
      const fail = (): never => {
        throw new Error('boom');
      };
      const { chart, harness, studies } = window;
      const { picture } = chart.chart as unknown as { picture: { layout: object | null } };
      const layer = Object.defineProperty(
        {},
        place,
        place === 'order' || place === 'history' ? { get: fail } : { value: fail },
      );
      const bad = harness.study('bad', {
        ...(!['attach', 'watch'].includes(place) && !place.startsWith('format') && { layer }),
        attach({ addPane, watch }) {
          addPane({ range: { min: 0, max: 1 } });
          if (place === 'attach') fail();
          if (place === 'watch') watch((state) => !state.live && fail());
          if (place === 'format') addPane({ range: { min: 0, max: 1 }, format: fail });
          // While only the crosshair moves, the layout of the frame before stays.
          const format = () => (picture.layout && window.act ? fail() : '');
          if (place === 'format under the crosshair') addPane({ range: { min: 0, max: 1 }, format });
        },
      });
      window.act = null;
      chart.chart.update({ modules: [studies[0]!, bad] });
    }, place);
    await nextFrame(page);
    if (place === 'format under the crosshair') {
      expect(await errors(page)).toEqual([]);
      await page.evaluate(() => (window.act = () => {}));
      const { top } = await page.evaluate(() => {
        const { picture } = window.chart.chart as unknown as { picture: { layout: { panes: { top: number }[] } } };
        return picture.layout.panes.at(-1)!;
      });
      await control(page, 'setCrosshair', { x: 300, y: top + 20 });
      await control(page, 'setCrosshair', null);
    }
    if (place === 'watch') await page.evaluate(() => window.chart.feed.disconnect());
    await nextFrame(page);
    if (place === 'watch') {
      await page.evaluate(() => {
        window.chart.feed.pages = [window.harness.generateBars(300, { step: 86_400_000 })];
        window.chart.feed.reconnect();
      });
      await expect(page.getByRole('status')).toHaveText('');
    }
    expect(await errors(page)).toEqual(['module-failed Module "bad" failed: boom']);
    expect(await rows(page)).toEqual(['bad: error', expect.stringMatching(/^good\d/)]);
    const last = await page.evaluate(async () => {
      const last = window.harness.generateBars(300, { step: 86_400_000 }).at(-1)!;
      window.chart.feed.emit(last);
      window.chart.feed.emit({ ...last, close: 101.25 });
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      const { texts } = window as unknown as { texts: { text: string }[] };
      return [texts.at(-1)!.text, window.studies[0]!.seen.mixed];
    });
    expect(last).toEqual(['101.25', 0]);
    expect(await rows(page)).toEqual(['bad: error', 'good101.25']);
    // As a chart that never had the module.
    const other = await page.evaluateHandle(async () => {
      const { harness } = window;
      const other = harness.mount({ bars: 300, chart: { modules: [harness.study('good')] } });
      while (!other.box.textContent!.includes('Close\u00a0')) await new Promise(requestAnimationFrame);
      const last = harness.generateBars(300, { step: 86_400_000 }).at(-1)!;
      other.feed.emit({ ...last, close: 101.25 });
      return other;
    });
    const isSame = () =>
      other.evaluate((other) =>
        (['base', 'overlay'] as const).map(
          (layer) => window.chart.canvas(layer).toDataURL() === other.canvas(layer).toDataURL(),
        ),
      );
    await expect.poll(isSame).toEqual([true, true]);
  });
}

test('symbol change: no value of the old symbol in the legend, also in onChange', async ({ page }) => {
  await mountStudies(page, [{ name: 'main' }, { name: 'own', options: { own: true } }]);
  await expectCandles(page);
  await nextFrame(page);
  expect(await rows(page)).toHaveLength(2);
  const seen = await page.evaluate(() => {
    const { chart, box } = window.chart;
    const text = () => box.textContent!;
    const seen: string[] = [];
    window.chart.feed.pages = [new Promise(() => {})];
    chart.update({ onChange: () => seen.push(text()) });
    chart.update({ symbol: 'MSFT' });
    seen.push(text());
    return seen;
  });
  expect(seen).toHaveLength(2);
  for (const text of seen) expect(text).not.toMatch(/\d\d\.\d\d|main|own/);
  expect(seen[1]).toContain('MSFT · 1D');
  await nextFrame(page);
  expect(await rows(page)).toEqual([]);
  // Without bars no layer is called.
  const calls = () => page.evaluate(() => window.studies.map(({ seen }) => [seen.draws, seen.updates.length]));
  const before = await calls();
  await control(page, 'setCrosshair', { x: 300, y: 100 });
  await control(page, 'zoomBy', 300, 1.1);
  expect(await calls()).toEqual(before);
});

test('a hidden chart gets a module, then is shown', async ({ page }) => {
  await mount(page);
  await expectCandles(page);
  await page.evaluate(() => (window.chart.box.style.display = 'none'));
  await nextFrame(page);
  await page.evaluate(() => {
    window.studies = [window.harness.study('late', { own: true })];
    window.chart.chart.update({ modules: window.studies });
  });
  await confirmLive(page);
  await nextFrame(page);
  expect(await rows(page)).toEqual([]);
  const first = await page.evaluate(
    () =>
      new Promise((resolve) => {
        // Created after the chart's observer, so it runs after it, still before the paint.
        new ResizeObserver(([entry]) => {
          if (!entry!.contentRect.width) return;
          const { chart, harness } = window;
          const { panes } = (chart.chart as unknown as { picture: { layout: { panes: unknown[] } } }).picture.layout;
          const row = chart.box.querySelector('[data-part=legend-row]')?.textContent;
          resolve({ panes: panes.length, line: harness.count(chart.canvas('base'), '#ffff00') > 100, row });
        }).observe(window.chart.box);
        window.chart.box.style.display = '';
      }),
  );
  expect(first).toEqual({ panes: 2, line: true, row: expect.stringMatching(/^late\d+\.\d{4}$/) });
});

test('a lost WebGL context with panes and lines', async ({ page }) => {
  await exposeContext(page);
  await mountStudies(page, [{ name: 'main' }, { name: 'own', options: { own: true } }]);
  await expectCandles(page);
  await confirmLive(page);
  await nextFrame(page);
  const before = [await picture(page), await rows(page)];
  await loseContext(page);
  await confirmLive(page);
  await nextFrame(page);
  // No value may stay next to an empty chart.
  expect(await rows(page)).toEqual([]);
  await expect(page.locator('[data-part=message]')).toContainText('Cannot draw the chart');
  expect((await errors(page)).length).toBe(1);
  await restoreContext(page);
  await expectCandles(page);
  await nextFrame(page);
  expect([await picture(page), await rows(page)]).toEqual(before);
  expect(await colored(page, YELLOW)).toBeGreaterThan(500);
  expect(await page.evaluate(() => window.studies.map(({ seen }) => seen.attached))).toEqual([1, 1]);
});

test('destroy removes elements, listeners and panes', async ({ page }) => {
  await page.addInitScript(() => {
    // Every listener outside of the chart's own elements that is still there.
    const live: string[] = [];
    Object.assign(window, { live });
    for (const target of [window, document]) {
      const { addEventListener, removeEventListener } = target;
      target.addEventListener = (type: string, ...rest: [never]) => {
        live.push(type);
        addEventListener.call(target, type, ...rest);
      };
      target.removeEventListener = (type: string, ...rest: [never]) => {
        live.splice(live.indexOf(type), 1);
        removeEventListener.call(target, type, ...rest);
      };
    }
  });
  await open(page);
  const result = await page.evaluate(async () => {
    const { harness } = window;
    const live = () => (window as unknown as { live: string[] }).live.length;
    const before = live();
    const input = document.createElement('input');
    const module = harness.study('a', {
      own: true,
      element: input,
      actions: [{ icon: 'remove', label: 'Remove', run() {} }],
    });
    const { box, chart, feed } = harness.mount({ chart: { modules: [module] } });
    while (!box.querySelector('[data-part=legend-row]')) await new Promise(requestAnimationFrame);
    const shown = input.isConnected;
    chart.destroy();
    const calls = [module.seen.draws, module.seen.states.length];
    feed.emit(harness.generateBars(121, { step: 86_400_000 }).at(-1)!);
    chart.update({ modules: [harness.study('b')] });
    await new Promise((resolve) => setTimeout(resolve, 100));
    return {
      ...{ shown, children: box.childNodes.length, connected: input.isConnected, listeners: live() - before },
      ...{
        cleaned: module.seen.cleaned,
        quiet: String(calls) === String([module.seen.draws, module.seen.states.length]),
      },
    };
  });
  expect(result).toEqual({ shown: true, children: 0, connected: false, listeners: 0, cleaned: 1, quiet: true });
});

test('no WebGL: modules are attached, nothing of theirs is shown, destroy cleans them up', async ({ page }) => {
  await noWebGl(page);
  await open(page);
  const result = await page.evaluate(async () => {
    const { harness } = window;
    const element = document.createElement('input');
    const [a, b] = [harness.study('a', { own: true, element }), harness.study('b')];
    const bad = harness.study('bad', {
      attach: () => {
        throw new Error('boom');
      },
    });
    const { box, chart, errors, feed } = harness.mount({ chart: { modules: [a, bad] } });
    const early = errors.length; // createChart has only just returned
    await new Promise((resolve) => setTimeout(resolve, 50));
    a.seen.chart!.update({ symbol: 'MSFT' });
    a.seen.chart!.redraw();
    const text = box.textContent;
    const attached = [a.seen.attached, a.seen.draws, element.isConnected];
    const [state] = a.seen.states;
    chart.update({ modules: [b] });
    const changed = [a.seen.cleaned, b.seen.attached];
    chart.destroy();
    chart.destroy();
    const codes = errors.map(({ code }) => code);
    return {
      ...{
        early,
        text,
        attached,
        changed,
        codes,
        cleaned: b.seen.cleaned,
        left: box.childNodes.length,
        calls: feed.calls,
      },
      state: [state!.symbol, state!.info, state!.status, state!.live],
      themes: a.seen.states.map(({ theme }) => theme.background),
    };
  });
  expect(result).toEqual({
    ...{
      early: 0,
      text: expect.stringMatching(/^bad: error.*WebGL2 is not available/),
      attached: [1, 0, false],
      changed: [1, 1],
    },
    ...{ codes: ['webgl-unavailable', 'module-failed'], cleaned: 1, left: 0, calls: [] },
    // The one of the harness comes with the list.
    themes: ['#101114', '#000000'],
    state: ['AAPL', null, 'failed', false],
  });
});

test('no WebGL: a failure goes to the newest onError', async ({ page }) => {
  await noWebGl(page);
  await open(page);
  const told = await page.evaluate(async () => {
    const { harness } = window;
    const told: string[] = [];
    const { chart } = harness.mount({ chart: { onError: ({ code }) => told.push(`old ${code}`) } });
    await Promise.resolve();
    chart.update({ onError: ({ code }) => told.push(`new ${code}`) });
    const bad = harness.study('bad', {
      attach: () => {
        throw new Error('boom');
      },
    });
    chart.update({ modules: [bad] });
    return told;
  });
  expect(told).toEqual(['old webgl-unavailable', 'new module-failed']);
});
