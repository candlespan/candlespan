// Foreign code that changes the chart while the chart is calling it.
import { expect, test, type Page } from '@playwright/test';
import type { ChartModule } from '../../src/module-types.ts';
import type { Chart, ChartState } from '../../src/types.ts';
import { colored, confirmLive, expectCandles, mount, nextFrame, open, openList, recordTexts } from './chart-setup.ts';
import { errors, mountStudies, rows } from './modules-setup.ts';

test('nothing of a module is told to the page before createChart has returned', async ({ page }) => {
  await open(page);
  const { log, calls } = await page.evaluate(async () => {
    const { harness } = window;
    const log: string[] = [];
    let chart: Chart | undefined;
    const report = (what: string) => log.push(`${what}, ${chart ? 'returned' : 'too early'}`);
    const feed = new harness.FakeDatafeed();
    feed.pages = [harness.generateBars(120, { step: 86_400_000 })];
    const box = document.body.appendChild(document.createElement('div'));
    box.style.height = '400px';
    const broken: ChartModule = {
      name: 'broken',
      attach() {
        throw new Error('boom');
      },
    };
    const chooser = harness.study('chooser', { attach: ({ update }) => update({ symbol: 'MSFT' }) });
    chart = harness.createChart(box, {
      symbol: 'AAPL',
      interval: '1D',
      datafeed: feed,
      modules: [broken, chooser],
      onError: ({ message }) => report(message),
      onChange: ({ symbol, status }) => report(`${symbol} ${status}`),
    });
    while (log.length < 3) {
      await new Promise(requestAnimationFrame);
    }
    chooser.seen.states.forEach(({ symbol, status }) => log.push(`module: ${symbol} ${status}`));
    return { log, calls: feed.calls };
  });
  expect(log).toEqual([
    'Module "broken" failed: boom, returned',
    'MSFT loading, returned',
    'MSFT ready, returned',
    'module: MSFT loading',
    'module: MSFT ready',
  ]);
  // Never the symbol that the module has replaced.
  expect(calls).toEqual(['resolve MSFT', 'bars latest', 'subscribe']);
});

test('without a change by a module the page is not told what it has asked for itself', async ({ page }) => {
  await open(page);
  const states = await page.evaluate(async () => {
    const states: ChartState[] = [];
    const { harness } = window;
    const chart = { onChange: (state: ChartState) => states.push(state), modules: [harness.study()] };
    harness.mount({ chart });
    await new Promise((resolve) => setTimeout(resolve, 50));
    return states.map(({ status }) => status);
  });
  expect(states).toEqual(['ready']);
});

test('a page that answers every failure with a new module that fails keeps its candles and its live price', async ({
  page,
}) => {
  await recordTexts(page);
  await mount(page);
  await expectCandles(page);
  await confirmLive(page);
  const seen = await page.evaluate(async () => {
    const { chart, harness } = window;
    let failures = 0;
    const failing = () =>
      harness.study(`bad ${failures}`, {
        layer: {
          draw(painter, { width, height }) {
            painter.rect(0, 0, width, height, '#ff00ff');
            throw new Error('boom');
          },
        },
      });
    chart.chart.update({
      modules: [failing()],
      onError() {
        failures++;
        chart.chart.update({ modules: [failing()] });
      },
    });
    const last = harness.generateBars(120, { step: 86_400_000 }).at(-1)!;
    const { texts } = window as unknown as { texts: { text: string }[] };
    const wrong: unknown[] = [];
    for (let i = 0; i < 20; i++) {
      const close = 100 + i / 4;
      chart.feed.emit({ ...last, close });
      const before = failures;
      // One frame tries once more than the list has entries, and the harness lists a theme and a language too.
      await new Promise(requestAnimationFrame);
      const count = (hex: string) => harness.count(chart.canvas('base'), hex);
      const frame = [texts.at(-1)!.text, count('#00ff00') > 0, count('#ff00ff'), failures - before];
      if (`${frame}` !== `${[close.toFixed(2), true, 0, 4]}`) {
        wrong.push(frame);
      }
    }
    // The page has had enough, and the next module is a good one.
    chart.chart.update({ modules: [harness.study('good')], onError: undefined });
    return wrong;
  });
  expect(seen).toEqual([]);
  await nextFrame(page);
  expect(await rows(page)).toEqual(['good104.75']);
});

test('a page that answers a failing attach with the same kind of list, again and again: it is not blocked, and the good modules stay', async ({
  page,
}) => {
  await mount(page);
  await expectCandles(page);
  for (let run = 0; run < 3; run++) {
    const lists = await page.evaluate(() => {
      const { chart, harness } = window;
      let lists = 0;
      const bad = () => harness.theme({ ...harness.dark, up: 'nope' });
      const make = () => (lists++, [harness.study('one'), bad(), bad(), harness.study('two')]);
      chart.chart.update({
        modules: make(),
        onError: ({ code }) => code === 'module-failed' && chart.chart.update({ modules: make() }),
      });
      return lists;
    });
    expect(lists).toBeLessThan(30);
    await nextFrame(page);
    expect(await rows(page)).toEqual([
      'theme: error',
      'theme: error',
      expect.stringMatching(/^one\d/),
      expect.stringMatching(/^two\d/),
    ]);
    expect(await colored(page, '#00ff00')).toBeGreaterThan(0);
    // The page has had enough.
    await page.evaluate(() => window.chart.chart.update({ onError: () => {} }));
  }
});

test('a page that answers failures with a good module at last: it is drawn, also without a new price', async ({
  page,
}) => {
  await mount(page);
  await expectCandles(page);
  await nextFrame(page);
  await page.evaluate(() => {
    const { chart, harness } = window;
    const bad = () =>
      harness.study('bad', {
        layer: {
          draw: () => {
            throw new Error('boom');
          },
        },
      });
    // As many as one frame tries, so the good one comes when this frame has given up.
    const answers = [bad(), bad(), bad(), harness.study('good', { own: true })];
    chart.chart.update({
      modules: [bad()],
      onError: () => chart.chart.update({ modules: [answers.shift()!] }),
    });
  });
  await nextFrame(page);
  await nextFrame(page);
  expect(await rows(page)).toEqual([expect.stringMatching(/^good\d/)]);
  expect(await colored(page, '#ffff00')).toBeGreaterThan(0);
});

test('a new list from onChange, during update({ symbol, modules }), wins over the one of that call', async ({
  page,
}) => {
  await mountStudies(page, [{ name: 'first' }]);
  await expectCandles(page);
  const lives = await page.evaluate(() => {
    const { chart, harness, studies } = window;
    const [second, third] = [harness.study('second'), harness.study('third')];
    window.studies = [...studies, second, third];
    const onChange = ({ status }: ChartState) => {
      if (status === 'loading') {
        chart.chart.update({ modules: [third] });
      }
    };
    chart.feed.pages = [harness.generateBars(60, { step: 86_400_000 })];
    chart.chart.update({ symbol: 'MSFT', modules: [second], onChange });
    return window.studies.map(({ seen }) => [seen.attached, seen.cleaned]);
  });
  expect(lives).toEqual([
    [1, 1],
    [0, 0],
    [1, 0],
  ]);
  await expectCandles(page);
  await nextFrame(page);
  expect(await rows(page)).toEqual([expect.stringMatching(/^third\d/)]);
});

const callers = {
  update: 'a layer',
  draw: 'a layer',
  legend: 'a layer',
  watch: 'a watcher',
  cleanup: 'a cleanup',
  run: 'a legend button',
  onError: 'the page',
  onChange: 'the page',
} as const;

const calls = {
  symbol: 'update({ symbol })',
  modules: 'update({ modules })',
  reload: 'reload()',
  destroy: 'destroy()',
} as const;

/** Lets foreign code call the chart from `caller`, once, and returns what the chart is after that. */
async function callFrom(page: Page, caller: keyof typeof callers, call: keyof typeof calls) {
  await page.evaluate(
    ({ caller, call }) => {
      const { chart, harness, studies } = window;
      const { chart: api, feed } = chart;
      const plain = harness.generateBars(120, { step: 86_400_000 });
      const higher = plain.map(({ time }) => ({ time, open: 999, high: 1001, low: 998, close: 1000 }));
      let done = false;
      const act = (from: string) => {
        if (from !== caller || done) {
          return;
        }
        done = true;
        if (call === 'symbol' || call === 'reload') {
          feed.pages = [higher];
        }
        if (call === 'symbol') {
          api.update({ symbol: 'NEW' });
        }
        if (call === 'modules') {
          api.update({ modules: [harness.study('new'), studies[0]!] });
        }
        if (call === 'reload') {
          api.reload();
        }
        if (call === 'destroy') {
          api.destroy();
        }
      };
      const actor: ChartModule = {
        name: 'actor',
        attach({ main, watch, reportError }) {
          watch(({ live }) => !live && act('watch'));
          main.addLayer({
            update: () => act('update'),
            draw: () => act('draw'),
            legend: harness.legendRows(() => {
              act('legend');
              return { label: 'actor', values: [], actions: [{ icon: 'remove', label: 'Run', run: () => act('run') }] };
            }),
          });
          if (caller === 'onError') {
            setTimeout(() => reportError(new Error('told')));
          }
          return () => act('cleanup');
        },
      };
      studies.push(actor as (typeof studies)[number]);
      api.update({
        modules: [studies[0]!, actor],
        onError: () => act('onError'),
        onChange: ({ live }) => !live && act('onChange'),
      });
    },
    { caller, call },
  );
  await nextFrame(page);
  if (caller === 'run') {
    await openList(page);
    await page.getByRole('button', { name: 'Run' }).press('Enter');
  }
  await page.evaluate((caller) => {
    const { chart, studies } = window;
    if (caller === 'watch' || caller === 'onChange') {
      chart.feed.disconnect();
    }
    if (caller === 'cleanup') {
      chart.chart.update({ modules: [studies[0]!] });
    }
  }, caller);
}

for (const [caller, who] of Object.entries(callers) as [keyof typeof callers, string][]) {
  for (const [call, name] of Object.entries(calls) as [keyof typeof calls, string][]) {
    test(`${name} from ${who} (${caller})`, async ({ page }) => {
      const thrown: string[] = [];
      page.on('pageerror', (error) => thrown.push(String(error)));
      page.on('console', (message) => message.type() === 'error' && thrown.push(message.text()));
      await mountStudies(page, [{ name: 'good' }]);
      await expectCandles(page);
      await confirmLive(page);
      await nextFrame(page);
      await callFrom(page, caller, call);

      const box = page.locator('[role=group]');
      if (call === 'destroy') {
        await expect(box).toHaveCount(0);
        await nextFrame(page);
        const after = await page.evaluate(() => {
          const { seen } = window.studies[0]!;
          return {
            children: window.chart.box.children.length,
            cleaned: seen.cleaned,
            unsubscribed: window.chart.feed.calls.at(-1),
          };
        });
        expect(after).toEqual({ children: 0, cleaned: 1, unsubscribed: 'unsubscribe' });
      } else {
        const good = call === 'modules' ? /^good\d/ : /^good1,?000/;
        await expect.poll(async () => (await rows(page)).find((row) => row!.startsWith('good'))).toMatch(good);
        await nextFrame(page);
        const names = (await rows(page)).map((row) => /^[a-z]+/.exec(row!)![0]);
        const kept = caller === 'cleanup' ? ['good'] : ['good', 'actor'];
        expect(names).toEqual(call === 'modules' ? ['new', 'good'] : kept);
        expect(await colored(page, '#00ff00')).toBeGreaterThan(0);
        const { attached, cleaned, mixed } = await page.evaluate(() => window.studies[0]!.seen);
        expect({ attached, cleaned, mixed }).toEqual({ attached: 1, cleaned: 0, mixed: 0 });
        // The chart, its rows and its price say the same.
        const [legend] = await page.locator('[data-part=legend]').allTextContents();
        const value = (await rows(page)).find((row) => row!.startsWith('good'))!.slice(4);
        expect(legend!.split('Close\u00a0')[1]).toBe(value);
      }
      expect(thrown).toEqual([]);
      expect(await errors(page)).toEqual([]);
    });
  }
}

test('a cleanup during destroy() starts nothing and reports nothing', async ({ page }) => {
  await mountStudies(page);
  await expectCandles(page);
  const seen = await page.evaluate(async () => {
    const { chart, harness, studies } = window;
    const told: string[] = [];
    const late = harness.study('late');
    const last: ChartModule = {
      name: 'last',
      attach:
        ({ update, reportError, addElement, redraw }) =>
        () => {
          update({ symbol: 'NEW' });
          chart.chart.update({ symbol: 'NEW', modules: [late] });
          chart.chart.reload();
          chart.chart.destroy();
          addElement('top', document.createElement('input'));
          redraw();
          reportError(new Error('not saved'));
        },
    };
    chart.chart.update({ modules: [...studies, last], onChange: ({ symbol }) => told.push(symbol) });
    const calls = chart.feed.calls.length;
    chart.chart.destroy();
    await new Promise((resolve) => setTimeout(resolve, 50));
    return {
      told,
      calls: chart.feed.calls.slice(calls),
      children: chart.box.children.length,
      late: late.seen.attached,
      cleaned: studies[0]!.seen.cleaned,
    };
  });
  expect(seen).toEqual({ told: [], calls: ['unsubscribe'], children: 0, late: 0, cleaned: 1 });
  expect(await errors(page)).toEqual([]);
});

test('a change of the page when a focused button goes away with the symbol: no report has the old info', async ({
  page,
}) => {
  await mountStudies(page, []);
  await expectCandles(page);
  const told = await page.evaluate(async () => {
    const { chart, harness, studies } = window;
    const actions = [{ icon: 'remove' as const, label: 'Remove', run() {} }];
    chart.chart.update({ modules: [...studies, harness.study('row', { own: true, actions })] });
    for (let i = 0; i < 2; i++) {
      await new Promise(requestAnimationFrame);
    }
    chart.box.querySelector<HTMLElement>('button[data-part=legend-action]')!.focus();
    const root = chart.box.querySelector<HTMLElement>('[role=group]')!;
    root.addEventListener('focus', () => chart.setLook({ theme: 'light' }), { once: true });
    const told: string[] = [];
    const onChange = ({ symbol, info, status, theme }: ChartState) =>
      told.push(`${symbol}/${info?.id ?? null} ${status} ${theme.background}`);
    chart.chart.update({ onChange });
    chart.chart.update({ symbol: 'MSFT' });
    return told;
  });
  expect(told).toEqual(['MSFT/null loading #ffffff']);
});

for (const call of ['reload()', 'a new datafeed', 'a disconnect'] as const) {
  test(`${call} when a focused button goes away with the symbol: no report has the old info, and nobody is asked for the old symbol`, async ({
    page,
  }) => {
    await mountStudies(page, []);
    await expectCandles(page);
    const seen = await page.evaluate(async (call) => {
      const { chart, harness } = window;
      const { box, feed, chart: api } = chart;
      const row = harness.study('row', { own: true, actions: [{ icon: 'remove', label: 'Remove', run() {} }] });
      api.update({ modules: [row] });
      for (let i = 0; i < 2; i++) {
        await new Promise(requestAnimationFrame);
      }
      box.querySelector<HTMLElement>('button[data-part=legend-action]')!.focus();
      const next = call === 'a new datafeed' ? new harness.FakeDatafeed() : feed;
      box.addEventListener(
        'focusin',
        () => {
          if (call === 'reload()') {
            api.reload();
          } else if (call === 'a disconnect') {
            feed.disconnect();
          } else {
            api.update({ datafeed: next });
          }
        },
        { once: true },
      );
      const text = ({ symbol, info, status }: ChartState) => `${symbol}/${info?.id ?? null} ${status}`;
      const told: string[] = [];
      api.update({ onChange: (state) => told.push(text(state)) });
      row.seen.states.length = 0;
      feed.calls = [];
      api.update({ symbol: 'MSFT' });
      const [old, asked] = [feed, next].map(({ calls }) => calls.filter((each) => each !== 'unsubscribe'));
      return { told, module: row.seen.states.map(text), old, asked };
    }, call);
    const asked = ['resolve MSFT'];
    expect(seen).toEqual({
      told: ['MSFT/null loading'],
      module: ['MSFT/null loading'],
      old: call === 'a new datafeed' ? [] : asked,
      asked,
    });
  });
}

test('reload() when a focused button goes away with the interval: the symbol is asked for again', async ({ page }) => {
  await mountStudies(page, []);
  await expectCandles(page);
  const seen = await page.evaluate(async () => {
    const { chart, harness } = window;
    const { box, feed, chart: api } = chart;
    api.update({
      modules: [harness.study('row', { own: true, actions: [{ icon: 'remove', label: 'Remove', run() {} }] })],
    });
    for (let i = 0; i < 2; i++) {
      await new Promise(requestAnimationFrame);
    }
    box.querySelector<HTMLElement>('button[data-part=legend-action]')!.focus();
    box.addEventListener(
      'focusin',
      () => {
        feed.info = { ...feed.info, tickSize: 0.5 }; // the symbol was split
        api.reload();
      },
      { once: true },
    );
    feed.calls = [];
    api.update({ interval: '1h' });
    for (let i = 0; i < 100 && !api.state.info; i++) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    return [api.state.info?.tickSize, feed.calls.filter((call) => call.startsWith('resolve'))];
  });
  expect(seen).toEqual([0.5, ['resolve AAPL']]);
});

test('a page that changes the symbol when a focused button goes away gets no row of the old symbol', async ({
  page,
}) => {
  await mountStudies(page, []);
  await expectCandles(page);
  const seen = await page.evaluate(async () => {
    const { chart, harness } = window;
    const frames = async () => {
      for (let i = 0; i < 2; i++) {
        await new Promise(requestAnimationFrame);
      }
    };
    const actions = [{ icon: 'remove' as const, label: 'Remove', run() {} }];
    const [first, second] = ['first', 'second'].map((name) => harness.study(name, { own: true, actions }));
    chart.chart.update({ modules: [first!, second!] });
    await frames();
    chart.box.querySelector('button')!.focus();
    const change = () => {
      chart.feed.pages = [new Promise(() => {})];
      chart.chart.update({ symbol: 'NEW' });
    };
    chart.box.addEventListener('focusin', change, { once: true });
    chart.chart.update({ modules: [second!] });
    // Runs right after the frame that was asked for just now.
    await new Promise(requestAnimationFrame);
    const texts = [...chart.box.querySelectorAll('[data-part=legend-row]')].map((row) => row.textContent);
    return { texts, changed: chart.feed.calls.includes('resolve NEW') };
  });
  expect(seen).toEqual({ texts: [], changed: true });
});

for (const place of ['update', 'draw', 'legend'] as const) {
  test(`a price that arrives during ${place} of a layer gets a frame of its own`, async ({ page }) => {
    await mountStudies(page, [{ name: 'good' }]);
    await expectCandles(page);
    await confirmLive(page);
    await nextFrame(page);
    const seen = await page.evaluate(async (place) => {
      const { chart, harness, studies } = window;
      const last = harness.generateBars(120, { step: 86_400_000 }).at(-1)!;
      const send = () => {
        if (!sender.seen.cleaned++) {
          chart.feed.emit({ ...last, close: 123.45 });
        }
        return null;
      };
      const actions = [{ icon: 'remove' as const, label: 'Remove', run() {} }];
      const left = harness.study('left', { layer: { legend: () => ({ label: 'left', values: [], actions }) } });
      chart.chart.update({ modules: [left, studies[0]!] });
      await new Promise(requestAnimationFrame);
      // The focus moves in the same frame, and the chart then tells its newest price in its name.
      chart.box.querySelector('button')!.focus();
      const sender = harness.study('sender', { layer: { draw() {}, legend: () => null, [place]: send } });
      chart.chart.update({ modules: [sender, studies[0]!] });
      const frames: string[][] = [];
      for (let i = 0; i < 3; i++) {
        await new Promise(requestAnimationFrame);
        const text = (part: string) => chart.box.querySelector(`[data-part=${part}]`)!.textContent!;
        frames.push([text('legend').split('Close\u00a0')[1]!, text('legend-row').slice(4)]);
      }
      return { frames, mixed: studies[0]!.seen.mixed, before: last.close.toFixed(2) };
    }, place);
    const [before, after] = [seen.before, '123.45'].map((price) => [price, price]);
    expect(seen).toMatchObject({ frames: [before, after, after], mixed: 0 });
    expect(await errors(page)).toEqual([]);
  });
}

test('after a reload with another tick size every number has the new one at once', async ({ page }) => {
  await mountStudies(page, [{ name: 'main' }, { name: 'own', options: { own: true } }]);
  await expectCandles(page);
  await nextFrame(page);
  const decimals = await page.evaluate(async () => {
    const { chart, harness } = window;
    chart.feed.info = { ...chart.feed.info, tickSize: 0.0001 };
    chart.feed.pages = [harness.generateBars(120, { step: 86_400_000 })];
    const seen = new Set<string>();
    const look = () => {
      const texts = [...chart.box.querySelectorAll('[data-part=legend], [data-part=legend-row]')];
      seen.add(texts.map((each) => /\.(\d+)$/.exec(each.textContent!)![1]!.length).join());
    };
    chart.chart.update({ onChange: look });
    chart.chart.reload();
    for (let i = 0; i < 20; i++) {
      look();
      await (i < 15 ? null : new Promise(requestAnimationFrame));
    }
    return [...seen];
  });
  // The prices, the row in the main pane, and the one in a pane of its own, which has two more.
  expect(decimals).toEqual(['2,2,4', '4,4,6']);
  expect(await errors(page)).toEqual([]);
});

test('a chart that cannot draw, for a reason that cannot be read', async ({ page }) => {
  await mount(page);
  await expectCandles(page);
  await page.evaluate(() => {
    const { baseLayer } = (window.chart.chart as unknown as { picture: { baseLayer: { draw(): void } } }).picture;
    baseLayer.draw = () => {
      throw Object.create(null);
    };
    window.chart.setLook({ locale: 'de' });
  });
  await expect(page.locator('[data-part=message]')).toContainText('Cannot draw the chart: unknown reason');
  expect(await errors(page)).toEqual(['render-failed Cannot draw the chart: unknown reason']);
});
