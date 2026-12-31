// What a chart shows can be configured, live. The input is in config-input.spec.ts.
import { expect, test, type Page } from '@playwright/test';
import type { ChartOptions } from '../../src/types.ts';
import {
  colored,
  control,
  countFrames,
  expectCandles,
  firstHistory,
  mount,
  nextFrame,
  open,
  recordTexts,
} from './chart-setup.ts';
import { layout, shown } from './input-setup.ts';
import { errors, rows } from './modules-setup.ts';

const legend = (page: Page) => page.locator('[data-part=legend]');
const root = (page: Page) => page.locator('[role=group]');
const update = async (page: Page, changes: Partial<ChartOptions>) => {
  await page.evaluate((changes) => window.chart.chart.update(changes), changes);
  await nextFrame(page);
};

/** A chart with a study in the main pane, one in a pane of its own, and the crosshair on a bar. */
async function mountAll(page: Page, chart: Partial<ChartOptions> = {}): Promise<void> {
  await open(page);
  await page.evaluate((chart) => {
    const { mount, study } = window.harness;
    window.studies = [study('main'), study('own', { own: true })];
    window.chart = mount({ chart: { ...chart, modules: window.studies } });
  }, chart);
  await expectCandles(page);
  await control(page, 'setCrosshair', { x: 300, y: 150 });
}

/** The texts that the overlay draws in one frame. */
async function overlayTexts(page: Page, draw: () => Promise<void>): Promise<string[]> {
  const texts = () =>
    page.evaluate(() => (window as unknown as { texts: { text: string }[] }).texts.splice(0).map(({ text }) => text));
  await texts();
  await draw();
  return texts();
}

const PRICE = /^\d+\.\d\d$/;

const VISIBLE: { [G in keyof ChartOptions]?: ChartOptions[G][] } = {
  candles: [{ width: 0.3 }, { wicks: false }, { hollow: false }],
  grid: [false, { vertical: true }],
  crosshair: [false, { vertical: false }, { horizontal: false }, { labels: false }],
  lastPrice: [false, { line: false }, { line: 'full' }, { color: 'direction' }, { label: false }],
  legend: [false, { symbol: false }, { prices: false }, { modules: false }, { background: 0.8 }],
  priceAxis: [false, { margin: 0.4 }, { minWidth: 100 }],
  timeAxis: [false],
  view: [{ barWidth: 20 }],
  panes: [{ height: 0.4 }, { maxHeight: 0.1 }],
};

for (const [group, values] of Object.entries(VISIBLE)) {
  test(`${group}: a value away from its default is visible, and undefined gives back the old pixels`, async ({
    page,
  }) => {
    await mountAll(page);
    const picture = async () => (await page.locator('body > div').screenshot()).toString('base64');
    const before = await picture();
    const seen = new Set([before]);
    for (const value of values) {
      await update(page, { [group]: value });
      seen.add(await picture());
      await update(page, { [group]: undefined });
      expect(await picture(), JSON.stringify(value)).toBe(before);
    }
    expect(seen.size).toBe(values.length + 1);
    expect(await errors(page)).toEqual([]);
  });
}

test('createChart takes the same options as update', async ({ page }) => {
  const all = Object.fromEntries(Object.entries(VISIBLE).map(([group, values]) => [group, values.at(-1)]));
  const picture = async () => (await page.locator('body > div').screenshot()).toString('base64');
  await mountAll(page, all);
  const created = await picture();
  await mountAll(page);
  await update(page, all);
  expect(await picture()).toBe(created);
});

test('false for every part at once: only candles, no room for axes, no error', async ({ page }) => {
  await recordTexts(page);
  const off = {
    grid: false,
    crosshair: false,
    lastPrice: false,
    legend: false,
    priceAxis: false,
    timeAxis: false,
    input: false,
  } as const;
  await mountAll(page);
  await update(page, { ...off, candles: { wicks: false } });
  const texts = await overlayTexts(page, () => update(page, { modules: [] }));
  expect(texts).toEqual([]);
  const { width, height } = await layout(page);
  expect([width, height]).toEqual([800, 500]);
  expect(await page.evaluate(() => window.harness.painted(window.chart.canvas('overlay')))).toBe(0);
  const colors = await page.evaluate(() => {
    const canvas = window.chart.canvas('base');
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
    const seen = new Set<string>();
    for (let i = 0; i < data.length; i += 4) {
      seen.add(data.slice(i, i + 3).join());
    }
    return [...seen].sort();
  });
  expect(colors).toEqual(['0,0,0', '0,255,0', '255,0,0']);
  const text = await root(page).evaluate((root) => (root as HTMLElement).innerText.trim());
  expect(text).toBe('');
  await expect(root(page)).toHaveAttribute('aria-label', /^AAPL, 1D, \d+\.\d\d$/);
  expect(await errors(page)).toEqual([]);
});

test('"Not live" and "test: error" are shown with legend: false', async ({ page }) => {
  const quiet = { symbol: false, time: false, prices: false, modules: false };
  for (const value of [false, quiet] as const) {
    await mountAll(page, { legend: value, priceAxis: false });
    expect(await rows(page)).toEqual([]);
    /** From the corner of the chart. */
    const place = async (text: string) => {
      const box = (await page.getByText(text).boundingBox())!;
      const { x, y } = (await root(page).boundingBox())!;
      return [box.x - x, box.y - y];
    };
    await page.evaluate(() => window.chart.feed.disconnect());
    await nextFrame(page);
    await expect(page.getByRole('status')).toHaveText('Not live');
    // Where the legend would begin, and not next to where it was. Its surface begins 4 px before the text.
    expect(await place('Not live')).toEqual([8, 6]);
    await page.evaluate(() => {
      const { chart, harness, studies } = window;
      const bad = harness.study('test', {
        layer: {
          draw: () => {
            throw new Error('boom');
          },
        },
      });
      chart.chart.update({ modules: [...studies, bad] });
    });
    await nextFrame(page);
    expect(await rows(page)).toEqual(['test: error']);
    await expect(page.getByRole('status')).toHaveText('Not live');
    await expect(page.locator('[data-part=legend-row]').getByText('test: error')).toBeVisible();
    await expect(legend(page)).toBeHidden();
  }
});

test('update changes each group live: one frame, no request, same zoom and place', async ({ page }) => {
  await countFrames(page);
  await mountAll(page);
  await control(page, 'zoomBy', 300, 1.5);
  await control(page, 'panBy', 200, 0);
  await firstHistory(page);
  const frames = () => page.evaluate(() => (window as unknown as { frameRequests: number }).frameRequests);
  const calls = () => page.evaluate(() => window.chart.feed.calls.length);
  const { barWidth, rightOffset } = await shown(page);
  expect(rightOffset).toBeLessThan(0);
  const requests = await calls();
  const others = {
    input: [false, { drag: false }],
    view: [{ rightBars: 20 }, { minBarWidth: 2 }, { maxBarWidth: 50 }],
  };
  for (const [group, values] of Object.entries({ ...VISIBLE, ...others })) {
    for (const value of [...values, undefined]) {
      const before = await frames();
      await update(page, { [group]: value });
      // nextFrame itself asks for two.
      expect((await frames()) - before - 2, `${group} ${JSON.stringify(value)}`).toBe(1);
      const now = await shown(page);
      expect([now.barWidth, now.rightOffset]).toEqual([barWidth, rightOffset]);
    }
    // The same again, in a new object.
    const before = await frames();
    await update(page, { [group]: undefined });
    await update(page, { [group]: {} });
    expect((await frames()) - before).toBe(4);
  }
  expect(await calls()).toBe(requests);
});

test('a bad value throws in createChart and in update, and changes nothing', async ({ page }) => {
  await mountAll(page);
  const thrown = await page.evaluate(() => {
    const attempt = (run: () => void) => {
      try {
        run();
        return 'nothing';
      } catch (error) {
        return String(error);
      }
    };
    const { chart, harness } = window;
    const canvases = document.querySelectorAll('canvas').length;
    const bad = { symbol: 'MSFT', candles: { width: 7 } };
    return [
      attempt(() => chart.chart.update(bad)),
      attempt(() => harness.mount({ chart: { grid: { lines: 1 } as never } })),
      chart.chart.state.symbol,
      document.querySelectorAll('canvas').length - canvases,
    ];
  });
  expect(thrown).toEqual([
    'RangeError: "candles.width" has to be from 0.1 to 1, got 7',
    'TypeError: Unknown option "grid.lines"',
    'AAPL',
    0,
  ]);
});

test('axes, labels and lines go one by one', async ({ page }) => {
  await recordTexts(page);
  await mountAll(page);
  const move = () => control(page, 'setCrosshair', { x: 300, y: 151 });
  const last = await page.evaluate(() =>
    window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!.close.toFixed(2),
  );
  const kinds = async (options: Partial<ChartOptions>) => {
    await update(page, options);
    const texts = await overlayTexts(page, move);
    await update(page, Object.fromEntries(Object.keys(options).map((key) => [key, undefined])));
    return {
      prices: texts.filter((text) => PRICE.test(text)).length > 3,
      last: texts.includes(last),
      cross: /^\w{3} \d+$/.test(texts.at(-1)!),
      dates: texts.some((text) => /^(\w{3}|\d{1,2})$/.test(text)),
    };
  };
  const all = { prices: true, last: true, cross: true, dates: true };
  expect(await kinds({})).toEqual(all);
  expect(await kinds({ crosshair: { labels: false } })).toEqual({ ...all, cross: false });
  expect(await kinds({ lastPrice: { label: false } })).toEqual({ ...all, last: false });
  expect(await kinds({ priceAxis: false })).toEqual({ ...all, prices: false, last: false });
  expect(await kinds({ timeAxis: false })).toEqual({ ...all, cross: false, dates: false });

  /** Pixels in the color of the crosshair in the column and in the row of the bar and the pointer. */
  const cross = async (crosshair: ChartOptions['crosshair']) => {
    await update(page, { crosshair });
    return page.evaluate(() => {
      const { data } = window.chart.canvas('overlay').getContext('2d')!.getImageData(0, 0, 744, 472);
      const lines = { column: new Map<number, number>(), row: new Map<number, number>() };
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 2]! < 100 || data[i]! > 50) {
          continue;
        }
        const [x, y] = [(i / 4) % 744, Math.floor(i / 4 / 744)];
        lines.column.set(x, (lines.column.get(x) ?? 0) + 1);
        lines.row.set(y, (lines.row.get(y) ?? 0) + 1);
      }
      return [Math.max(0, ...lines.column.values()) > 100, Math.max(0, ...lines.row.values()) > 100];
    });
  };
  if ((await page.evaluate(() => devicePixelRatio)) === 1) {
    expect(await cross({})).toEqual([true, true]);
    expect(await cross({ vertical: false })).toEqual([false, true]);
    expect(await cross({ horizontal: false })).toEqual([true, false]);
    expect(await cross({ horizontal: false, vertical: false })).toEqual([false, false]);
  }
});

test('without the label of the last price every tick has its label', async ({ page }) => {
  await recordTexts(page);
  await mountAll(page);
  const labels = async (lastPrice: ChartOptions['lastPrice']) => {
    // So that the last price is exactly at a tick.
    await page.evaluate(() => {
      const last = window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!;
      window.chart.feed.emit({ ...last, close: Math.round(last.close) });
    });
    await nextFrame(page);
    const texts = await overlayTexts(page, () => update(page, { lastPrice, crosshair: false }));
    const { panes } = await layout(page);
    return [texts.filter((text) => PRICE.test(text)).length, panes[0]!.ticks.length];
  };
  const [without, ticks] = await labels(false);
  expect(without).toBe(ticks);
  // The tag of the last price is there in place of one of them.
  expect((await labels({}))[0]).toBe(ticks);
});

test('with crosshair: false the legend stays on the last bar, and with all of its parts off it follows', async ({
  page,
}) => {
  await mountAll(page);
  const hovered = await legend(page).textContent();
  await control(page, 'setCrosshair', null);
  const last = await legend(page).textContent();
  expect(hovered).not.toBe(last);
  await control(page, 'setCrosshair', { x: 300, y: 150 });
  await update(page, { crosshair: { vertical: false, horizontal: false, labels: false } });
  expect(await legend(page).textContent()).toBe(hovered);
  expect(await colored(page, '#0000ff', 'overlay')).toBe(0);
  await update(page, { crosshair: false });
  expect(await legend(page).textContent()).toBe(last);
  expect(await rows(page)).toEqual([expect.stringMatching(/^main/), expect.stringMatching(/^own/)]);
  await update(page, { crosshair: undefined });
  expect(await legend(page).textContent()).toBe(hovered);
});

test('legend: symbol, time and prices one by one, and the room for the axis follows its width', async ({ page }) => {
  await mountAll(page);
  await update(page, { legend: { prices: false } });
  await expect(legend(page)).toHaveText(/^AAPL · 1D · Selected · [A-Z][a-z]{2} \d+ [▲▼–]$/);
  await update(page, { legend: { time: false, prices: false } });
  await expect(legend(page)).toHaveText('AAPL · 1D');
  await update(page, { legend: { symbol: false, time: false } });
  await expect(legend(page)).toHaveText(/^Open\s\d+\.\d\d\s+High\s\d+\.\d\d\s+Low\s\d+\.\d\d\s+Close\s\d+\.\d\d$/);
  const right = async (priceAxis: ChartOptions['priceAxis']) => {
    await update(page, { priceAxis });
    return page.evaluate(() => {
      const row = window.chart.box.querySelector('[data-part=legend-row]')!;
      const own = [...window.chart.box.querySelectorAll('[data-part=legend-row]')].at(-1)!;
      const { right } = window.chart.box.getBoundingClientRect();
      return [row.closest('div[style*=absolute]')!, own.parentElement!].map(
        (box) => right - box.getBoundingClientRect().right,
      );
    });
  };
  // Other panes leave the whole axis free, also where it is wider than usual because of a value on it.
  const [prices, own] = await right(undefined);
  const { width } = await layout(page);
  expect([prices, own]).toEqual([800 - width + 12, 800 - width + 12]);
  expect(own).toBeGreaterThan(64);
  expect(await right(false)).toEqual([12, 12]);
});

for (const name of ['dark', 'light'] as const) {
  test(`text of a legend with a background has a contrast of 4.5 over candles, ${name}`, async ({ page }) => {
    await mount(page, { theme: name, chart: { legend: { background: 0.8 } } });
    await expect(legend(page)).toContainText('C');
    await page.evaluate(() => {
      const { study } = window.harness;
      window.chart.chart.update({ modules: [study('main'), study('own', { own: true })] });
      window.chart.feed.disconnect();
    });
    await nextFrame(page);
    const seen = await page.evaluate((name) => {
      const numbers = (css: string) => css.match(/[\d.]+/g)!.map(Number);
      const luminance = (rgb: number[]) => {
        const [r, g, b] = rgb.map((value) =>
          value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4,
        );
        return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
      };
      const theme = window.harness[name];
      const candles = [theme.up, theme.down].map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
      const parts = [...window.chart.box.querySelectorAll('[data-part=legend], [data-part=legend-row]')];
      return parts.map((part) => {
        const { backgroundColor, color } = getComputedStyle(part);
        const [r, g, b, alpha] = numbers(backgroundColor);
        const text = luminance(numbers(color).slice(0, 3));
        const contrasts = candles.map((candle) => {
          const behind = luminance([r!, g!, b!].map((value, i) => value * alpha! + candle[i]! * (1 - alpha!)));
          return (Math.max(text, behind) + 0.05) / (Math.min(text, behind) + 0.05);
        });
        return {
          alpha,
          least: Math.min(...contrasts),
          left: part.getBoundingClientRect().left - window.chart.box.getBoundingClientRect().left,
        };
      });
    }, name);
    expect(seen).toHaveLength(3);
    for (const { alpha, least, left } of seen) {
      expect(alpha).toBeCloseTo(0.8, 2);
      expect(least).toBeGreaterThan(4.5);
      // 4 px more on each side than the text, which stays where it was.
      expect(left).toBe(8);
    }
  });
}

test('panes: heights follow the shares, all together stay below maxHeight', async ({ page }) => {
  await mount(page, { extraPanes: 2, chart: { panes: { height: 0.3 } } });
  await expectCandles(page);
  const heights = async () => (await layout(page)).panes.map(({ height }) => height);
  // Two times 0.3 of 472 would be more than half.
  expect(await heights()).toEqual([236, 118, 118]);
  await update(page, { panes: { height: 0.3, maxHeight: 0.8 } });
  expect(await heights()).toEqual([190, 141, 141]);
  await update(page, { panes: { height: 0.1 } });
  expect(await heights()).toEqual([378, 47, 47]);
  await update(page, { panes: undefined });
  expect(await heights()).toEqual([284, 94, 94]);
});

test('the columns of a module are as wide as the candles', async ({ page }) => {
  await mountAll(page);
  const widths = () =>
    page.evaluate(async () => {
      let seen = 0;
      const layer = { draw: (_: unknown, { bodyWidth }: { bodyWidth: number }) => void (seen = bodyWidth) };
      window.chart.chart.update({ modules: [window.harness.study('width', { layer })] });
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      return seen;
    });
  const dpr = await page.evaluate(() => devicePixelRatio);
  const usual = await widths();
  await update(page, { candles: { width: 0.3 } });
  const narrow = await widths();
  expect(usual).toBeGreaterThan(4);
  expect(narrow).toBeLessThanOrEqual(0.3 * 8);
  expect(narrow).toBeGreaterThan(0.3 * 8 - 2 / dpr);
});

test.describe('at a density of 1.5', () => {
  test.use({ deviceScaleFactor: 1.5 });

  test('the wick of a frame is one pixel of the screen wide, and 0 without wicks', async ({ page }) => {
    await mountAll(page);
    await page.evaluate(() => {
      const layer = {
        draw: (_: unknown, { wickWidth }: { wickWidth: number }) => void (document.title = String(wickWidth)),
      };
      window.chart.chart.update({ modules: [window.harness.study('width', { layer })] });
    });
    await expect(page).toHaveTitle(String(1 / 1.5));
    await update(page, { candles: { wicks: false } });
    await expect(page).toHaveTitle('0');
  });
});
