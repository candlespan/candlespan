// The Vue composables: what every wrapper does, and what is of Vue alone.
import { expect, type Page } from '@playwright/test';
import type { SettingsApi, VolumeSettings } from '../../src/volume.ts';
import { countFrames, nextFrame, noWebGl } from './chart-setup.ts';
import { button, testContent } from './wrapper-content.ts';
import { testLife } from './wrapper-life.ts';
import { testModules } from './wrapper-modules.ts';
import { testOptions } from './wrapper-options.ts';
import { prepareSaving, saves, testSaved } from './wrapper-saved.ts';
import { calls, expectLive, loads, test } from './wrapper-setup.ts';

type VolumeApi = SettingsApi<VolumeSettings>;

declare global {
  interface Window {
    counts: { options: number; states: number; loads: number };
    other: { value: number };
    failed: { value: string };
    part: { value: string };
  }
}

async function open(page: Page): Promise<void> {
  await page.goto('/test/browser/vue.html');
  await page.waitForFunction(() => window.vue);
}

testOptions(open);
testModules(open);
testLife(open);
testSaved(open);
testContent(open, { logsCaught: false });

/** The chart of a component of its own in window.app, as far as the tests here need it. */
const expectChart = (page: Page, count: number) =>
  expect(page.locator('[role=group][aria-roledescription]')).toHaveCount(count);

test('getOptions runs only for what it has read: not for other state, a price, a status or an error', async ({
  page,
}) => {
  await countFrames(page);
  await open(page);
  await page.evaluate(() => {
    const { vue } = window;
    const { h, shallowRef, watch } = vue;
    const datafeed = vue.feed();
    window.counts = { options: 0, states: 0, loads: 0 };
    window.other = shallowRef(0);
    window.failed = shallowRef('');
    const missing = async () => {
      window.counts.loads++;
      throw new Error('404');
    };
    const modules = [...vue.look(), missing];
    const Chart = vue.defineComponent(() => {
      const host = shallowRef<HTMLElement | null>(null);
      const { chart, state } = vue.useChart(host, () => {
        window.counts.options++;
        return {
          symbol: 'AAPL',
          interval: '1D',
          datafeed,
          modules,
          onError: ({ code }) => void (window.failed.value = code),
        };
      });
      watch(state, () => window.counts.states++, { flush: 'sync' });
      Object.assign(window, {
        app: {
          feed: datafeed,
          ref: {
            get current() {
              return chart.value;
            },
          },
        },
      });
      return () => [
        h('p', `${window.other.value} ${state.value?.status} ${window.failed.value}`),
        h('div', { ref: host, style: vue.style }),
      ];
    });
    vue.createApp(Chart).mount(document.body.appendChild(document.createElement('div')));
  });
  await expectLive(page);
  await expect(page.locator('p')).toHaveText('0 ready module-failed');
  await nextFrame(page);
  const [before, requests] = [
    await page.evaluate(() => ({ ...window.counts, frames: window.frameRequests })),
    await calls(page),
  ];
  expect(before).toMatchObject({ options: 1, loads: 1 });
  await page.evaluate(async () => {
    for (let i = 1; i <= 1000; i++) {
      window.other.value = i;
      await window.vue.nextTick();
    }
  });
  await expect(page.locator('p')).toHaveText('1000 ready module-failed');
  expect(await page.evaluate(() => ({ ...window.counts, frames: window.frameRequests }))).toEqual(before);
  expect(await calls(page)).toEqual(requests);
  await page.evaluate(() => {
    const last = window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!;
    for (let i = 1; i <= 1000; i++)
      window.app.feed.emit({ ...last, close: last.close + i / 100, high: last.high + i / 100 });
  });
  const { frames: _, ...counts } = before;
  expect(await page.evaluate(() => window.counts)).toEqual(counts);
});

test('Vue makes no proxy of the chart, also in a store', async ({ page }) => {
  await open(page);
  const result = await page.evaluate(() => {
    const { vue } = window;
    const app = (window.app = vue.mount());
    const chart = app.ref.current!;
    const store = vue.reactive({ chart: null as unknown, list: [] as unknown[] });
    store.chart = chart;
    store.list.push(chart);
    return [vue.isProxy(chart), store.chart === chart, store.list[0] === chart];
  });
  expect(result).toEqual([false, true, true]);
  await expectLive(page);
});

test('the chart follows its element: a v-if makes another one, KeepAlive keeps it until the end', async ({ page }) => {
  await open(page);
  await page.evaluate(async () => {
    const { vue } = window;
    const { h, KeepAlive, shallowRef } = vue;
    const datafeed = vue.feed();
    window.part = shallowRef('chart');
    const seen: unknown[] = [];
    const Chart = vue.defineComponent({
      name: 'Chart',
      setup() {
        const host = shallowRef<HTMLElement | null>(null);
        const { chart } = vue.useChart(host, () => ({ symbol: 'AAPL', interval: '1D', datafeed }));
        vue.onMounted(() => seen.push(chart.value!.state.symbol));
        vue.onBeforeUnmount(() => seen.push(chart.value && 'still there'));
        vue.onUnmounted(() => seen.push(chart.value));
        Object.assign(window, {
          app: {
            feed: datafeed,
            ref: {
              get current() {
                return chart.value;
              },
            },
            seen,
          },
        });
        return () => (window.part.value === 'no element' ? null : h('div', { ref: host, style: vue.style }));
      },
    });
    const cached = () =>
      h(KeepAlive, { include: window.part.value === 'evicted' ? [] : ['Chart'] }, () =>
        /chart|element/.test(window.part.value) ? h(Chart) : null,
      );
    vue.createApp(vue.defineComponent(() => cached)).mount(document.body.appendChild(document.createElement('div')));
  });
  await expectLive(page);
  const show = (part: string) => page.evaluate((part) => ((window.part.value = part), window.vue.nextTick()), part);
  const count = async (call: string) => (await calls(page)).filter((each) => each === call).length;

  await page.locator('[role=group]').evaluate((element) => void (element.dataset.kept = ''));
  await show('away');
  await expectChart(page, 0);
  expect(await count('unsubscribe')).toBe(0);
  await show('chart');
  await expect(page.locator('[role=group][data-kept]')).toHaveCount(1);

  await show('no element');
  await expectChart(page, 0);
  expect(await count('unsubscribe')).toBe(1);
  expect(await page.evaluate(() => window.app.ref.current)).toBeNull();
  await page.evaluate(() => void window.app.feed.pages.push(...window.vue.feed().pages));
  await show('chart');
  await expectLive(page);
  await expect(page.locator('[role=group]:not([data-kept])')).toHaveCount(1);
  expect(await count('resolve AAPL')).toBe(2);

  await show('away');
  await show('evicted');
  expect(await count('unsubscribe')).toBe(2);
  expect(await page.evaluate(() => window.app.seen)).toEqual(['AAPL', 'still there', null]);
});

test('an option that the chart refuses reaches the handler of the app, and the next good one counts', async ({
  page,
}) => {
  await open(page);
  const result = await page.evaluate(async () => {
    const { vue } = window;
    const { h, shallowRef } = vue;
    const caught: string[] = [];
    const timezone = shallowRef('Mars/Phobos');
    const symbol = shallowRef('AAPL');
    const datafeed = vue.feed();
    let used!: ReturnType<typeof vue.useChart>;
    const app = vue.createApp(
      vue.defineComponent(() => {
        const host = shallowRef<HTMLElement | null>(null);
        used = vue.useChart(host, () => ({ symbol: symbol.value, interval: '1D', datafeed, timezone: timezone.value }));
        return () => h('div', { ref: host, style: vue.style });
      }),
    );
    app.config.errorHandler = (error) => void caught.push((error as Error).name);
    app.mount(document.body.appendChild(document.createElement('div')));
    const states = [used.chart.value && 'chart'];
    const now = async () => {
      await vue.nextTick();
      states.push(`${used.state.value!.symbol} ${used.state.value!.timezone}`);
    };
    timezone.value = 'UTC';
    await now();
    // Refused as a whole, so the symbol has to come with the next one.
    timezone.value = 'Mars/Deimos';
    symbol.value = 'MSFT';
    await now();
    timezone.value = 'Asia/Tokyo';
    await now();
    return { caught, states, requests: datafeed.calls.filter((call) => call.startsWith('resolve')) };
  });
  expect(result).toEqual({
    caught: ['RangeError', 'RangeError'],
    states: [null, 'AAPL UTC', 'AAPL UTC', 'MSFT Asia/Tokyo'],
    requests: ['resolve AAPL', 'resolve MSFT'],
  });
});

test('getOptions throws once: the app hears of it, and the chart stays and takes the next options', async ({
  page,
}) => {
  await open(page);
  const result = await page.evaluate(async () => {
    const { vue } = window;
    const { h, shallowRef } = vue;
    const caught: string[] = [];
    const symbol = shallowRef('AAPL');
    const datafeed = vue.feed();
    let used!: ReturnType<typeof vue.useChart>;
    const app = vue.createApp(
      vue.defineComponent(() => {
        const host = shallowRef<HTMLElement | null>(null);
        used = vue.useChart(host, () => {
          if (symbol.value === 'none') throw new Error('no such symbol');
          return { symbol: symbol.value, interval: '1D', datafeed };
        });
        return () => h('div', { ref: host, style: vue.style });
      }),
    );
    app.config.errorHandler = (error) => void caught.push((error as Error).message);
    app.mount(document.body.appendChild(document.createElement('div')));
    const first = used.chart.value;
    const seen: unknown[] = [];
    for (const next of ['none', 'MSFT']) {
      symbol.value = next;
      await vue.nextTick();
      seen.push(used.chart.value === first && used.chart.value!.state.symbol);
    }
    return { caught, seen };
  });
  expect(result).toEqual({ caught: ['no such symbol'], seen: ['AAPL', 'MSFT'] });
});

test('in a scope of the page: the chart ends with the scope, and never begins in one that has ended', async ({
  page,
}) => {
  await open(page);
  const result = await page.evaluate(async () => {
    const { vue } = window;
    const { h, shallowRef } = vue;
    const symbol = shallowRef('AAPL');
    const datafeed = vue.feed();
    const scopes = [vue.effectScope(), vue.effectScope(), vue.effectScope(true)];
    const mount = (scope: (typeof scopes)[number]) => {
      let used!: ReturnType<typeof vue.useChart>;
      const app = vue.createApp(
        vue.defineComponent(() => {
          const host = shallowRef<HTMLElement | null>(null);
          used = scope.run(() => vue.useChart(host, () => ({ symbol: symbol.value, interval: '1D', datafeed })))!;
          if (scope === scopes[1]) scope.stop();
          return () => h('div', { ref: host, style: vue.style });
        }),
      );
      app.mount(document.body.appendChild(document.createElement('div')));
      return { app, used };
    };
    const [stopped, early, detached] = scopes.map(mount);
    const began = [stopped, early, detached].map((each) => each!.used.chart.value !== null);
    scopes[0]!.stop();
    detached!.app.unmount(); // its scope goes on, and its element has left
    symbol.value = 'MSFT';
    await vue.nextTick();
    return {
      began,
      left: [stopped, detached].map((each) => each!.used.chart.value !== null),
      charts: document.querySelectorAll('[role=group]').length,
      loads: datafeed.calls.filter((call) => call.startsWith('resolve')),
    };
  });
  expect(result).toEqual({
    began: [true, false, true],
    left: [false, false],
    charts: 0,
    loads: ['resolve AAPL', 'resolve AAPL'],
  });
});

test('one `reactive` as the options: the chart gets what is changed in it, and a list that grows', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const { vue, harness } = window;
    const { h, markRaw, reactive, shallowRef } = vue;
    window.studies = ['first', 'second'].map((name) => markRaw(harness.study(name)));
    const datafeed = markRaw(vue.feed());
    const options = reactive({
      symbol: 'AAPL',
      interval: '1D' as const,
      datafeed,
      modules: window.studies.slice(0, 1),
    });
    const Chart = vue.defineComponent(() => {
      const host = shallowRef<HTMLElement | null>(null);
      const { chart } = vue.useChart(host, () => options);
      Object.assign(window, {
        options,
        app: {
          feed: datafeed,
          ref: {
            get current() {
              return chart.value;
            },
          },
        },
      });
      return () => h('div', { ref: host, style: vue.style });
    });
    vue.createApp(Chart).mount(document.body.appendChild(document.createElement('div')));
  });
  const symbol = await page.evaluate(async () => {
    const { options } = window as unknown as { options: { symbol: string; modules: typeof window.studies } };
    options.symbol = 'MSFT';
    options.modules.push(window.studies[1]!);
    await window.vue.nextTick();
    return window.app.ref.current!.state.symbol;
  });
  expect(symbol).toBe('MSFT');
  expect(await page.evaluate(() => window.studies.map(({ seen }) => [seen.attached, seen.cleaned]))).toEqual([
    [1, 0],
    [1, 0],
  ]);
});

test('a symbol that a module has chosen reaches the state of the page and comes back without a second load', async ({
  page,
}) => {
  await open(page);
  await page.evaluate(() => {
    window.studies = [window.harness.study('search')];
    const app = (window.app = window.vue.mount({
      modules: window.studies,
      onChange: ({ symbol }) => app.set({ symbol }),
    }));
  });
  await expectLive(page);
  const before = (await loads(page)).length;
  await page.evaluate(() => window.studies[0]!.seen.chart!.update({ symbol: 'MSFT' }));
  const load = ['unsubscribe', 'resolve MSFT', 'subscribe'];
  await expect.poll(async () => (await loads(page)).slice(before)).toEqual(load);
  await nextFrame(page);
  expect((await loads(page)).slice(before)).toEqual(load);
  expect(await page.evaluate(() => [window.app.props.symbol, window.app.ref.current!.state.symbol])).toEqual([
    'MSFT',
    'MSFT',
  ]);
});

test('a change after onSave was taken away, before Vue has told the chart: the old one has it', async ({ page }) => {
  await open(page);
  await prepareSaving(page);
  await page.evaluate(async () => {
    const app = (window.app = window.vue.mount(window.savingProps({}, true)));
    const done = app.set({ onSave: undefined });
    (app.ref.current!.modules as unknown as { volume: VolumeApi }).volume.set({ height: 0.4 });
    await done;
  });
  expect(await saves(page)).toEqual([[{ layout: { volume: { height: 0.4 } } }, {}]]);
});

test('without WebGL2 the state says so from the start, and nothing is asked for', async ({ page }) => {
  await noWebGl(page);
  await open(page);
  const result = await page.evaluate(async () => {
    const { vue } = window;
    const { h, shallowRef } = vue;
    const [datafeed, changes] = [vue.feed(), [] as string[]];
    const box = document.body.appendChild(document.createElement('div'));
    vue
      .createApp(
        vue.defineComponent(() => {
          const host = shallowRef<HTMLElement | null>(null);
          const { chart, state } = vue.useChart(host, () => ({
            symbol: 'AAPL',
            interval: '1D',
            datafeed,
            onError() {},
            onChange: ({ status }) => void changes.push(status),
          }));
          return () => [
            h('p', `${state.value?.status} ${chart.value !== null}`),
            h('div', { ref: host, style: vue.style }),
          ];
        }),
      )
      .mount(box);
    await vue.nextTick();
    return { text: box.querySelector('p')!.textContent, calls: datafeed.calls, changes };
  });
  expect(result).toEqual({ text: 'failed true', calls: [], changes: [] });
});

test('what a server has rendered is taken over: no mismatch, one chart, one load', async ({ page }) => {
  await open(page);
  // `test` fails for the warning of a mismatch.
  const html = await page.evaluate(async () => {
    const { vue } = window;
    const { h, shallowRef } = vue;
    const datafeed = vue.feed();
    const App = vue.defineComponent(() => {
      const host = shallowRef<HTMLElement | null>(null);
      const { chart, state } = vue.useChart(host, () => ({ symbol: 'AAPL', interval: '1D', datafeed }));
      const { Outlet } = vue.useChartContent(vue.defineComponent(() => () => h('p')));
      Object.assign(window, {
        app: {
          feed: datafeed,
          ref: {
            get current() {
              return chart.value;
            },
          },
        },
      });
      return () => [
        h('p', state.value?.status ?? 'no chart yet'),
        h('div', { ref: host, style: vue.style }),
        h(Outlet),
      ];
    });
    const html = await vue.renderToString(vue.createSSRApp(App));
    const box = document.body.appendChild(document.createElement('div'));
    box.innerHTML = html;
    box.querySelector('div')!.dataset.server = '';
    vue.createSSRApp(App).mount(box);
    return html;
  });
  expect(html).toContain('no chart yet');
  await expectLive(page);
  await expect(page.locator('[data-server] > [role=group]')).toHaveCount(1);
  expect((await calls(page)).filter((call) => call === 'resolve AAPL')).toHaveLength(1);
});

test('an error in a handler of the component reaches the app, and the panel keeps what was typed', async ({
  page,
  logged,
}) => {
  await open(page);
  await page.evaluate(() => {
    Object.assign(window, { news: [], newsFails: false });
    window.app = window.vue.mountContent();
  });
  await expectLive(page);
  await button(page, 'News').click();
  const panel = page.getByRole('region', { name: 'News' });
  await panel.locator('input').fill('abc');
  await panel.getByRole('button', { name: 'Fail' }).click();
  await expect.poll(() => logged.join('\n')).toContain('a press');
  logged.splice(0);
  await expect(panel.locator('input')).toHaveValue('abc');
  expect(await page.evaluate(() => window.news)).toEqual(['mounted']);
});

test('a component that loads later: the page stays, and the dialog gives the focus to its first field then', async ({
  page,
}) => {
  await open(page);
  await page.evaluate(() => {
    const { vue } = window;
    const Late = vue.defineAsyncComponent(
      () =>
        new Promise<ReturnType<typeof vue.defineComponent>>((resolve) => {
          window.arrive = () => resolve(vue.defineComponent(() => () => vue.h('input', { 'aria-label': 'Amount' })));
        }),
    );
    window.app = vue.mountContent(false, Late);
  });
  await expectLive(page);
  await button(page, 'Deposit').click();
  await expect(page.getByRole('dialog', { name: 'Deposit' })).toBeVisible();
  await page.waitForFunction(() => window.arrive !== undefined);
  await page.evaluate(() => window.arrive());
  await expect(page.getByLabel('Amount')).toBeFocused();
  await expectChart(page, 1);
});
