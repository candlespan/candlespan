// What a trader has set leaves the chart and comes back.
import { expect, test, type Page } from '@playwright/test';
import type { SavedChart } from '../../src/module-apis.ts';
import type { ModuleChart, ModuleEntry } from '../../src/module-types.ts';
import type { Chart, ChartOptions } from '../../src/types.ts';
import { randomJunk } from '../helpers/random-saved.ts';
import { numbers } from '../helpers/numbers.ts';
import { noWebGl, open } from './chart-setup.ts';
import { errors } from './modules-setup.ts';

interface Size {
  size: number;
  list: readonly { key: string }[];
}

declare global {
  interface Window {
    sizes: Record<string, ModuleChart<Size>>; // by name of the module
    toldSizes: Record<string, number[]>; // the sizes that each module was told
    calls: [now: SavedChart, before: SavedChart][];
    sized(name?: string, attached?: (chart: ModuleChart<Size>) => (() => void) | void): ModuleEntry;
    start(modules: ModuleEntry[], options?: Partial<ChartOptions>): Chart<ModuleEntry>;
  }
}

const DEFAULT = [{ key: 'a' }, { key: 'b' }];

/** window.sized makes a module with a number and a list with keys, window.start a chart that writes down what `onSave` gets. */
async function prepare(page: Page): Promise<void> {
  await open(page);
  await page.evaluate((list) => {
    Object.assign(window, { sizes: {}, toldSizes: {}, calls: [] });
    window.sized = (name = 'size', attached) =>
      ({
        name,
        settings: {
          size: { type: 'number', label: 'Size', default: 1, min: 1, max: 10 },
          list: {
            default: list,
            read(value: unknown) {
              if (Array.isArray(value)) return value;
              throw new Error('needs a list');
            },
          },
        },
        attach(chart: ModuleChart<Size>) {
          window.sizes[name] = chart;
          window.toldSizes[name] = [];
          chart.settings.watch(() => void window.toldSizes[name]!.push(chart.settings.now.size));
          const cleanup = attached?.(chart);
          return cleanup && { cleanup };
        },
      }) as ModuleEntry;
    window.start = (modules, options) => {
      const onSave: ChartOptions['onSave'] = (now, before) => void window.calls.push([now, before]);
      window.chart = window.harness.mount({ bare: true, chart: { onSave, ...options, modules } });
      return window.chart.chart as unknown as Chart<ModuleEntry>;
    };
  }, DEFAULT);
}

const layout = (size: object) => ({ layout: { size } });

test('what was saved counts at once, and onSave is not called for it', async ({ page }) => {
  await prepare(page);
  const seen = await page.evaluate(async () => {
    window.start([window.sized()], { saved: { layout: { size: { size: 4 } } } });
    const first = window.sizes.size!.settings.now.size;
    await new Promise(requestAnimationFrame);
    return [first, window.calls.length];
  });
  expect(seen).toEqual([4, 0]);
});

test('a change by the trader: one onSave, with the text of the chart, and the module has the value already', async ({
  page,
}) => {
  await prepare(page);
  const seen = await page.evaluate(() => {
    const inside: unknown[] = [];
    const chart = window.start([window.sized()], {
      onSave: (now, before) => void inside.push([now === chart.saved, before, window.toldSizes.size!.at(-1)]),
    });
    window.sizes.size!.settings.set({ size: 5 });
    return [inside, chart.saved];
  });
  expect(seen).toEqual([[[true, {}, 5]], layout({ size: 5 })]);
});

test('a module that throws in its watch on the first change of a list: before has the list of the page', async ({
  page,
}) => {
  await prepare(page);
  const calls = await page.evaluate(() => {
    const module = window.sized('size', ({ settings }) => {
      settings.watch(() => {
        if (settings.now.list.length === 1) throw new Error('boom');
      });
    });
    window.start([module]);
    window.sizes.size!.settings.set({ list: [{ key: 'b' }] });
    return window.calls;
  });
  expect(calls).toEqual([[layout({ list: [{ key: 'b' }] }), layout({ list: DEFAULT })]]);
  await expect.poll(() => errors(page)).toEqual([expect.stringContaining('boom')]);
});

test('open: every module hears once, also with the same value, and onSave does not', async ({ page }) => {
  await prepare(page);
  const seen = await page.evaluate(() => {
    const chart = window.start([window.sized(), window.sized('other')], { saved: { layout: { other: { size: 3 } } } });
    chart.open({ layout: { size: { size: 7 }, other: { size: 3 } } });
    return [window.toldSizes, window.calls, chart.saved];
  });
  expect(seen).toEqual([{ size: [1, 7], other: [3, 3] }, [], { layout: { size: { size: 7 }, other: { size: 3 } } }]);
});

test('open while a module loads, and one that fails: both parts are in chart.saved, before and after', async ({
  page,
}) => {
  await prepare(page);
  const text = { layout: { late: { size: 6 }, broken: { size: 8 } } };
  const seen = await page.evaluate(async (text) => {
    let arrive!: () => void;
    const late = window.sized('late');
    const load = () => new Promise<any>((resolve) => (arrive = () => resolve(late)));
    const broken = window.sized('broken', () => {
      throw new Error('boom');
    });
    const chart = window.start([load, broken]);
    chart.open(text);
    const before = JSON.stringify(chart.saved);
    arrive();
    await new Promise((resolve) => setTimeout(resolve));
    return [before, JSON.stringify(chart.saved), window.sizes.late!.settings.now.size];
  }, text);
  expect(seen).toEqual([JSON.stringify(text), JSON.stringify(text), 6]);
});

test('onSave throws: onError has save-failed, the chart goes on, and the next call has both changes', async ({
  page,
}) => {
  await prepare(page);
  const calls = await page.evaluate(async () => {
    window.start([window.sized()], {
      onSave(now, before) {
        window.calls.push([now, before]);
        if (window.calls.length === 1) throw new Error('quota');
      },
    });
    await Promise.resolve();
    const { settings } = window.sizes.size!;
    settings.set({ size: 5 });
    settings.set({ list: [] });
    return window.calls;
  });
  expect(calls).toEqual([
    [layout({ size: 5 }), {}],
    [layout({ size: 5, list: [] }), layout({ list: DEFAULT })],
  ]);
  expect(await errors(page)).toEqual(['save-failed "onSave" threw: quota']);
});

test('onSave throws until the end: the next chart that gets chart.saved tells it, with the old before', async ({
  page,
}) => {
  await prepare(page);
  const seen = await page.evaluate(async () => {
    const onSave = () => {
      throw new Error('quota');
    };
    const chart = window.start([window.sized()], { onSave, onError() {}, saved: { layout: { size: { size: 2 } } } });
    window.sizes.size!.settings.set({ size: 5 });
    console.error = () => {};
    chart.destroy();
    window.start([window.sized()], { saved: JSON.parse(JSON.stringify(chart.saved)) });
    await Promise.resolve();
    const ofCopy = window.calls.length;
    window.start([window.sized()], { saved: chart.saved });
    await Promise.resolve();
    return [ofCopy, window.calls];
  });
  expect(seen).toEqual([0, [[layout({ size: 5 }), layout({ size: 2 })]]]);
});

test('a new onSave hears of what the old one had no chance to', async ({ page }) => {
  await prepare(page);
  const calls = await page.evaluate(() => {
    const chart = window.start([window.sized()], { onSave: undefined });
    window.sizes.size!.settings.set({ size: 5 });
    chart.update({ onSave: (now, before) => void window.calls.push([now, before]) });
    return window.calls;
  });
  expect(calls).toEqual([[layout({ size: 5 }), {}]]);
});

test('a symbol in saved does nothing', async ({ page }) => {
  await prepare(page);
  const seen = await page.evaluate(() => {
    const chart = window.start([], { saved: { symbol: 'TSLA' } as object });
    return [chart.state.symbol, window.chart.feed.calls.some((call) => call.includes('TSLA'))];
  });
  expect(seen).toEqual(['AAPL', false]);
});

test('junk in saved: the chart is ready, and onError says what is not used', async ({ page }) => {
  await prepare(page);
  const next = numbers(11);
  const junk = Array.from({ length: 40 }, (_, i) =>
    i % 2 ? randomJunk(next) : { layout: { size: randomJunk(next) }, person: randomJunk(next) },
  );
  const seen = await page.evaluate(async (junk) => {
    const codes = new Set<string>();
    for (const saved of [...junk, { layout: 5 }]) {
      const chart = window.start([window.sized()], {
        saved: saved as object,
        onError: ({ code }) => void codes.add(code),
      });
      while (chart.state.status === 'loading') await new Promise((resolve) => setTimeout(resolve));
      if (chart.state.status !== 'ready' || !(window.sizes.size!.settings.now.size >= 1)) return saved;
      chart.destroy();
      window.chart.box.remove();
    }
    return [...codes].sort();
  }, junk);
  expect(seen).toEqual(['invalid-data']);
});

test('without WebGL2: saved gives back the text, also after a set, open replaces it, and onSave is never called', async ({
  page,
}) => {
  await noWebGl(page);
  await prepare(page);
  const seen = await page.evaluate(() => {
    const chart = window.start([window.sized()], { saved: { layout: { size: { size: 4 } } } });
    const { settings } = window.sizes.size!;
    const texts = [settings.now.size, chart.saved];
    settings.set({ size: 9 });
    texts.push(chart.saved);
    chart.open({ layout: { size: { size: 6 } } });
    return [...texts, settings.now.size, chart.saved, window.calls.length];
  });
  expect(seen).toEqual([4, layout({ size: 4 }), layout({ size: 4 }), 6, layout({ size: 6 }), 0]);
});

test('a module that sets a last value in its cleanup: onSave has it before destroy returns', async ({ page }) => {
  await prepare(page);
  const seen = await page.evaluate(() => {
    const chart = window.start([
      window.sized(
        'size',
        ({ settings }) =>
          () =>
            settings.set({ size: 8 }),
      ),
    ]);
    chart.destroy();
    const { length } = window.calls;
    chart.open({});
    return [length, window.calls, chart.saved];
  });
  expect(seen).toEqual([1, [[layout({ size: 8 }), {}]], layout({ size: 8 })]);
});

test('destroy inside of onSave: nothing throws, and nothing is told after it', async ({ page }) => {
  await prepare(page);
  const seen = await page.evaluate(() => {
    const chart = window.start([window.sized()], {
      onSave(now, before) {
        window.calls.push([now, before]);
        chart.destroy();
      },
    });
    const { settings } = window.sizes.size!;
    settings.set({ size: 5 });
    settings.set({ size: 6 });
    return [window.calls.length, chart.saved];
  });
  expect(seen).toEqual([1, layout({ size: 5 })]);
  expect(await errors(page)).toEqual([]);
});
