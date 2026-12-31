import { expect, test } from 'vitest';
import { language } from '../../src/i18n.ts';
import { pl } from '../helpers/pl.ts';
import type { ChartModule, Frame, Layer, ModuleEntry, Painter } from '../../src/module-types.ts';
import { theme } from '../../src/theme.ts';
import type { Bar } from '../../src/types.ts';
import { candleWidths } from '../../src/render/candles.ts';
import { DrawList } from '../../src/render/draw-list.ts';
import { createPainter } from '../../src/render/pane-painter.ts';
import { volume, type SettingsApi, type VolumeOptions, type VolumeSettings } from '../../src/volume.ts';
import { bar } from '../helpers/bars.ts';
import { drawnRects } from '../helpers/drawn.ts';
import { FakeChart, themeOf } from '../helpers/fake-module.ts';

type Api = SettingsApi<VolumeSettings>;

const bars = (...volumes: (number | undefined)[]): Bar[] =>
  volumes.map((each, i) => (each === undefined ? bar(i) : { ...bar(i), volume: each }));

/** Not a spread: an instance keeps what it has from its class. */
const behind = (options: VolumeOptions = {}): VolumeOptions =>
  Object.assign(Object.create(options), { pane: 'main', color: 'direction' });

/** A chart with the module behind the candles, and what its layer draws and says for these bars. */
function setup(options?: Partial<VolumeOptions>, more: ModuleEntry[] = []) {
  const chart = new FakeChart();
  const module = volume(behind(options));
  chart.host.set([module, ...more]);
  const layer = () => chart.host.panes[0]!.layers[0]!;
  let shown: readonly Bar[] = [];
  const load = (next: readonly Bar[]) => {
    shown = next;
    layer().update!({ bars: next, symbol: chart.state.current.info!, complete: true, interval: '1D', waited: 0 });
  };
  const draw = (from = 0, to = shown.length - 1) => {
    const columns: { x: number; y: number; width: number; height: number; color: string; opacity?: number }[] = [];
    const painter: Painter = {
      rect: (x, y, width, height, color, opacity) => void columns.push({ x, y, width, height, color, opacity }),
      line() {},
      fill() {},
      axisLabel() {},
      text() {},
    };
    const frame: Frame = {
      bars: shown,
      from,
      to,
      width: 800,
      height: 500,
      barWidth: 10,
      bodyWidth: 7,
      wickWidth: 1,
      theme: chart.state.current.theme,
      x: (index) => index * 10 + 5,
      y: () => 0,
      value: () => 0,
      index: () => 0,
      legendHeight: 0,
    };
    layer().draw(painter, frame);
    return columns;
  };
  const legend = (index: number) => layer().legend!(index);
  const value = (index: number) => legend(index)?.values[0]?.text;
  return {
    chart,
    module,
    layer,
    load,
    draw,
    legend,
    value,
    api: () => (chart.host.apis as unknown as { volume: Api }).volume,
  };
}

const heights = (columns: { height: number }[]) => columns.map((column) => column.height);

test('the tallest visible column is a fifth of the pane, the others in proportion', () => {
  const { load, draw } = setup();
  load(bars(1_000_000, 400, 200, 100));
  expect(draw(1)).toEqual([
    { x: 11.5, y: 400, width: 7, height: 100, color: expect.any(String), opacity: 0.5 },
    { x: 21.5, y: 450, width: 7, height: 50, color: expect.any(String), opacity: 0.5 },
    { x: 31.5, y: 475, width: 7, height: 25, color: expect.any(String), opacity: 0.5 },
  ]);
  expect(heights(draw(2))).toEqual([100, 50]);
});

test('a traded bar keeps a column next to one with a far larger volume, a bar without volume gets none', () => {
  const { load, layer, chart } = setup();
  load(bars(100_000, 1000, 10, 5, 4, 2, 1, 0, undefined));
  // Below 1 the browser is zoomed out.
  for (const dpr of [0.25, 0.5, 0.8, 0.9, 1, 1.25, 1.5, 2, 2.625, 3]) {
    for (const height of [120, 333, 334, 500, 501, 501.5, 502, 503]) {
      const list = new DrawList();
      const painter = createPainter(list, { top: 0, width: 800, height, dpr }, () => 0xff00ff00);
      const frame = { bars: bars(100_000, 1000, 10, 5, 4, 2, 1, 0, undefined), from: 0, to: 8, height, bodyWidth: 7 };
      layer().draw(painter, {
        ...frame,
        theme: chart.state.current.theme,
        x: (i: number) => i * 10 + 5,
      } as unknown as Frame);
      const columns = drawnRects(list);
      expect([dpr, height, columns.length]).toEqual([dpr, height, 7]);
      for (const column of columns) {
        expect(column.h).toBeGreaterThanOrEqual(1);
      }
    }
  }
});

test('columns are translucent, so they never lie on each other, and the largest of those that share one is seen', () => {
  const { load, layer, chart } = setup();
  const all = bars(...Array.from({ length: 400 }, (_, i) => (i === 390 ? 1000 : 100 + (i % 7))));
  load(all);
  const wrong: string[] = [];
  for (const dpr of [1, 1.25, 1.5, 2, 3]) {
    for (const barWidth of [0.5, 0.7, 0.8, 1, 1.3, 2, 8]) {
      const list = new DrawList();
      const painter = createPainter(list, { top: 0, width: 800, height: 300, dpr }, () => 0xff00ff00);
      const frame = {
        bars: all,
        from: 0,
        to: 399,
        width: 800,
        height: 300,
        barWidth,
        bodyWidth: candleWidths(barWidth, dpr, 0.7).body / dpr,
        wickWidth: 1,
      };
      const x = (index: number) => 800 - (400 - 1 - index + 0.5) * barWidth;
      layer().draw(painter, {
        ...frame,
        theme: chart.state.current.theme,
        x,
        y: () => 0,
        value: () => 0,
        index: () => 0,
        legendHeight: 0,
      });
      const columns = drawnRects(list);
      const overlap = columns.some((column, i) => i > 0 && column.x < columns[i - 1]!.x + columns[i - 1]!.w);
      // A fifth of the pane, and where its bar is.
      const tall = columns
        .filter((column) => column.h === 60 * dpr)
        .map((column) => column.x / dpr + column.w / dpr / 2 - x(390));
      if (overlap || tall.length !== 1 || Math.abs(tall[0]!) > 1) {
        wrong.push(`${barWidth} at ${dpr}`);
      }
    }
  }
  expect(wrong).toEqual([]);
});

test('up and down colors by close >= open', () => {
  const { load, draw, legend } = setup();
  load([
    { ...bar(0), open: 9, volume: 1 },
    { ...bar(1), open: 10, volume: 1 },
    { ...bar(2), open: 11, volume: 1 },
  ]);
  const [up, down] = ['#00ff00', '#ff0000'];
  expect(draw().map((column) => column.color)).toEqual([up, up, down]);
  expect([0, 1, 2].map((i) => legend(i)!.values[0]!.color)).toEqual(['#00ff00', '#00ff00', '#ff0000']);
});

test('another theme changes the colors in the next frame', () => {
  const { chart, module, load, draw } = setup();
  load(bars(1));
  draw();
  chart.host.set([module, theme({ ...themeOf('x'), up: '#112233' })]);
  expect(draw()[0]!.color).toBe('#112233');
});

test('a bar without a volume, and with volume 0, has no column', () => {
  const { load, draw } = setup();
  load(bars(undefined, 0, 5));
  expect(draw().map((column) => column.x)).toEqual([21.5]);
  load(bars(undefined, 0, 0));
  expect(draw()).toEqual([]);
});

test('a volume that is not a number from 0 up is like no volume', () => {
  const { load, draw, legend } = setup();
  load(bars(NaN, -5, Infinity, -Infinity, '7' as unknown as number, null as unknown as number, 10));
  expect(draw()).toEqual([expect.objectContaining({ x: 61.5, height: 100 })]);
  for (let i = 0; i < 6; i++) {
    expect(legend(i)).toEqual({ label: 'Volume', values: [] });
  }
});

test('legend: 1234 -> "1.2K" in en-US, "1234" or its local form in pl', () => {
  const english = setup(undefined, [language({ locale: 'en-US' })]);
  english.load(bars(1234, 0));
  expect([english.value(0), english.value(1)]).toEqual(['1.2K', '0']);
  expect(english.legend(0)!.label).toBe('Volume');

  english.chart.host.set([english.module, language(pl)]);
  expect(english.legend(0)!.label).toBe('Wolumen');
  expect(english.value(0)).toBe(new Intl.NumberFormat('pl', { notation: 'compact' }).format(1234));
  expect(english.value(0)).not.toBe('1.2K');
});

test('a symbol without any volume has no legend row', () => {
  const { load, legend } = setup();
  load(bars(undefined, undefined));
  expect(legend(1)).toBeNull();
  load(bars(0, 0)); // feeds without volume often send 0
  expect(legend(1)).toBeNull();
});

test('a symbol without volume after one with volume: no column, no row', () => {
  const { load, draw, legend } = setup();
  load(bars(5, 6));
  expect(draw()).toHaveLength(2);
  expect(legend(1)).not.toBeNull();
  load(bars(undefined, undefined));
  expect(draw()).toEqual([]);
  expect(legend(1)).toBeNull();
});

test('the price range is the same with and without the module', () => {
  const { chart, layer, load } = setup();
  load(bars(5, 6));
  expect(chart.host.panes).toHaveLength(1);
  expect(chart.host.panes[0]!.layers).toHaveLength(1);
  expect(layer().range!(0, 1)).toBeNull();
  expect(layer().order).toBe('below');
});

test('height, opacity and legend: as options, and live through chart.modules.volume.update', () => {
  const { chart, load, draw, legend, api } = setup({ height: 1, opacity: 0.25, legend: false });
  load(bars(5, 10));
  expect(heights(draw())).toEqual([250, 500]);
  expect(draw()[0]!.opacity).toBe(0.25);
  expect(legend(0)).toBeNull();

  const before = chart.redraws;
  api().update({ height: 0.5 });
  api().update({ opacity: 0, legend: true });
  expect(chart.redraws).toBe(before + 2);
  expect(heights(draw())).toEqual([125, 250]);
  expect(draw()[0]!.opacity).toBe(0);
  expect(legend(0)).not.toBeNull();
  api().update({});
  expect(heights(draw())).toEqual([125, 250]);
});

test('update: undefined puts an option back to its default, not to what the module was made with', () => {
  const { load, draw, legend, api } = setup({ height: 1, opacity: 0.25, legend: false });
  load(bars(10));
  api().update({ height: undefined });
  expect(draw()).toMatchObject([{ height: 100, opacity: 0.25 }]);
  api().update({ opacity: undefined, legend: undefined });
  expect(draw()).toMatchObject([{ height: 100, opacity: 0.5 }]);
  expect(legend(0)).not.toBeNull();
});

test('the trader over the page: set 0.5, update 0.3, Default', () => {
  const { chart, load, draw, api } = setup();
  load(bars(10));
  const seen = [
    () => api().set({ height: 0.5 }),
    () => api().update({ height: 0.3 }),
    () => api().set({ height: undefined }),
  ].map((act) => {
    act();
    return [heights(draw())[0], api().from.height];
  });
  expect(seen).toEqual([
    [250, 'layout'],
    [250, 'layout'],
    [150, 'page'],
  ]);
  const { redraws } = chart;
  api().set({ opacity: 1 });
  api().set({ opacity: 1 });
  expect(chart.redraws).toBe(redraws + 1);
});

test('now has all from the start, and a new volume() in its place keeps what the trader has set', () => {
  const { chart, load, draw, api } = setup({ height: 0.4 });
  expect(api().now).toEqual({ pane: 'main', color: 'direction', height: 0.4, opacity: 0.5, legend: true });
  expect(api().from.height).toBe('page');
  api().set({ height: 0.5 });
  chart.host.set([volume(behind({ height: 0.3, opacity: 1 }))]);
  load(bars(10));
  expect(draw()).toMatchObject([{ height: 250, opacity: 1 }]);
});

test('an instance keeps what it has from its class', () => {
  class Saved {
    get height() {
      return 0.4;
    }
  }
  const { load, draw } = setup(new Saved());
  load(bars(10));
  expect(heights(draw())).toEqual([200]);
});

test('one module in two charts: update changes only its own', () => {
  const module: ChartModule<'volume', Api> = volume(behind({ height: 0.4 }));
  const [a, b] = [new FakeChart(), new FakeChart()];
  for (const chart of [a, b]) {
    chart.host.set([module]);
  }
  (a.host.apis as unknown as { volume: Api }).volume.update({ height: 1 });
  const height = (chart: FakeChart) => {
    const layer: Layer = chart.host.panes[0]!.layers[0]!;
    let drawn = 0;
    const painter: Painter = {
      rect: (_x, _y, _w, height) => void (drawn = height),
      line() {},
      fill() {},
      axisLabel() {},
      text() {},
    };
    const frame = { bars: bars(1), from: 0, to: 0, height: 100, bodyWidth: 5, theme: themeOf('x'), x: () => 0 };
    layer.draw(painter, frame as unknown as Frame);
    return drawn;
  };
  expect([height(a), height(b)]).toEqual([100, 40]);
});

const wrong: [options: unknown, error: typeof TypeError | typeof RangeError, named: string][] = [
  [{ height: 0 }, RangeError, '"height"'],
  [{ height: 0.009 }, RangeError, 'At least 0.01'],
  [{ height: 1.01 }, RangeError, '"height"'],
  [{ height: -0.2 }, RangeError, '"height"'],
  [{ height: NaN }, RangeError, '"height"'],
  [{ height: '0.2' }, TypeError, '"height"'],
  [{ height: null }, TypeError, '"height"'],
  [{ opacity: -0.1 }, RangeError, '"opacity"'],
  [{ opacity: 1.1 }, RangeError, '"opacity"'],
  [{ opacity: NaN }, RangeError, '"opacity"'],
  [{ opacity: true }, TypeError, '"opacity"'],
  [{ legend: 0 }, TypeError, '"legend"'],
  [{ pane: 'below' }, RangeError, 'Not one of own, main'],
  [{ pane: null }, TypeError, '"pane"'],
  [{ color: 'red' }, RangeError, '"color"'],
  [{ colour: 'red' }, TypeError, 'unknown setting "colour"'],
  [{ toString: 1 }, TypeError, 'unknown setting "toString"'],
  [{ height: 0.9, opacity: 2 }, RangeError, '"opacity"'],
  [null, TypeError, 'the settings have to be an object'],
  [0.5, TypeError, 'the settings have to be an object'],
];

test('bad values throw, in volume() and in update before anything changes', () => {
  const { load, draw, api, chart } = setup();
  load(bars(10));
  const redraws = chart.redraws;
  for (const [options, error, named] of wrong) {
    for (const call of [() => volume(options as VolumeOptions), () => api().update(options as VolumeOptions)]) {
      expect(call).toThrow(error);
      expect(call).toThrow(named);
    }
  }
  expect(heights(draw())).toEqual([100]);
  expect(chart.redraws).toBe(redraws);
  expect(chart.host.failed).toEqual([]);
  for (const edge of [{ height: 1, opacity: 1 }, { height: 0.01, opacity: 0 }, {}, undefined]) {
    expect(() => volume(edge)).not.toThrow();
  }
});

test('the options object may change afterwards without effect', () => {
  const options = { height: 0.5 };
  const { load, draw } = setup(options);
  options.height = 1;
  load(bars(10));
  expect(heights(draw())).toEqual([250]);
});

/** The module as it is without options: what its pane has, and what is drawn there when 100 is 1 pixel high. */
function setupPane(options?: VolumeOptions) {
  const chart = new FakeChart();
  chart.host.set([volume(options)]);
  const extra = () => chart.host.panes.slice(1);
  const layer = () => extra()[0]!.layers[0]!;
  let shown: readonly Bar[] = [];
  const load = (next: readonly Bar[]) => {
    shown = next;
    chart.host.panes[0]!.layers[0]!.update!({
      bars: next,
      symbol: chart.state.current.info!,
      complete: true,
      interval: '1D',
      waited: 0,
    });
  };
  const draw = (of: Layer) => {
    const columns: { y: number; height: number; color: string }[] = [];
    const painter = {
      rect: (_x: number, y: number, _w: number, height: number, color: string) =>
        void columns.push({ y, height, color }),
    };
    const frame = {
      bars: shown,
      from: 0,
      to: shown.length - 1,
      height: 100,
      barWidth: 10,
      bodyWidth: 7,
      theme: chart.state.current.theme,
      x: (index: number) => index * 10 + 5,
      y: (value: number) => 100 - value / 100,
    };
    of.draw(painter as unknown as Painter, frame as unknown as Frame);
    return columns;
  };
  const api = () => (chart.host.apis as unknown as { volume: Api }).volume;
  return { chart, extra, layer, load, draw, api };
}

test('without options: a pane of its own from 0, columns on its axis in the color of the text, nothing in the main pane', () => {
  const { chart, extra, layer, load, draw } = setupPane();
  expect(extra()).toHaveLength(1);
  load(bars(1000, 0, undefined, 4000));
  expect(extra()[0]!.range).toEqual({ min: 0 });
  expect(extra()[0]!.format!(60_000)).toBe('60K');
  expect(layer().range!(0, 3)).toEqual({ min: 0, max: 4000 });
  expect(layer().range!(0, 0)).toEqual({ min: 0, max: 1000 });
  expect(layer().range!(1, 2)).toBeNull();
  const { text } = themeOf('x');
  expect(draw(layer())).toEqual([
    { y: 90, height: 10, color: text },
    { y: 60, height: 40, color: text },
  ]);
  expect(layer().legend!(3)).toEqual({ label: 'Volume', values: [{ text: '4K', color: text }] });
  const main = chart.host.panes[0]!.layers[0]!;
  expect([draw(main), main.legend!(3)]).toEqual([[], null]);
});

test('a symbol without volume has no pane, the next one with volume has it again', () => {
  const { extra, load } = setupPane();
  load(bars(undefined, 0));
  expect(extra()).toEqual([]);
  load(bars(undefined, 0, 7));
  expect(extra()).toHaveLength(1);
  load(bars(5));
  expect(extra()).toHaveLength(1);
});

test('pane and color change live, and each works with both values of the other', () => {
  const { chart, extra, layer, load, draw, api } = setupPane({ color: 'direction' });
  load(bars(1000));
  const { up, text } = themeOf('x');
  expect(draw(layer())).toEqual([{ y: 90, height: 10, color: up }]);
  api().update({ pane: 'main' });
  expect(extra()).toEqual([]);
  const main = chart.host.panes[0]!.layers[0]!;
  expect(draw(main)).toEqual([{ y: 80, height: 20, color: up }]);
  expect(main.legend!(0)).not.toBeNull();
  api().update({ color: undefined });
  expect(draw(main)).toEqual([{ y: 80, height: 20, color: text }]);
  api().update({ pane: undefined });
  expect(extra()).toHaveLength(1);
  expect(draw(main)).toEqual([]);
});
