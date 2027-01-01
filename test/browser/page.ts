import * as history from '../../examples/made-up-history.ts';
import * as markets from '../../examples/made-up-markets.ts';
import { highLow } from '../../examples/modules/high-low.ts';
import { createChartDom } from '../../src/chart/chart-dom.ts';
import { ChartView } from '../../src/chart/chart-view.ts';
import { priceMargin, resolveConfig } from '../../src/chart/config.ts';
import { LegendRows } from '../../src/chart/legend-rows.ts';
import { legendLook, showQuote } from '../../src/chart/legend.ts';
import type { PaneSource } from '../../src/chart/panes.ts';
import * as chartTypes from '../../src/chart-types.ts';
import { menuButton } from '../../src/controls/menu-button.ts';
import { openMenu } from '../../src/controls/menu.ts';
import { fromRow } from '../../src/controls/popup.ts';
import { SEARCH_DEFAULTS, SearchField } from '../../src/controls/search/field.ts';
import { readMatches } from '../../src/controls/search/matches.ts';
import { openValueForm } from '../../src/controls/value-form.ts';
import {
  arrow,
  arrowDown,
  arrowUp,
  brush,
  callout,
  channel,
  cyclicLines,
  curve,
  drawings,
  ellipse,
  elliottCorrection,
  elliottImpulse,
  fibonacci,
  fibonacciChannel,
  fibonacciExtension,
  fibonacciFan,
  fibonacciTimeZones,
  headAndShoulders,
  horizontalLine,
  horizontalRay,
  longPosition,
  measure,
  path,
  pitchfork,
  priceLabel,
  ray,
  rectangle,
  regressionChannel,
  shortPosition,
  text,
  timeRange,
  trendLine,
  triangle,
  verticalLine,
  xabcd,
} from '../../src/drawings.ts';
import { language } from '../../src/i18n.ts';
import { pl } from '../helpers/pl.ts';
import { createChart } from '../../src/index.ts';
import { Catalog } from '../../src/indicators/catalog.ts';
import { createMenu } from '../../src/indicators/menu.ts';
import * as indicators from '../../src/indicators.ts';
import { indicatorSets } from '../../src/indicators/sets.ts';
import { volumeStudies } from '../../src/indicators/volume-studies.ts';
import { legendRows } from '../../src/legend-rows.ts';
import { links } from '../../src/links.ts';
import { otherSymbols, pricesAt } from '../../src/other-symbols.ts';
import type { ChartModule, Layer, ModuleEntry } from '../../src/module-types.ts';
import { cssColors } from '../../src/render/css-color.ts';
import { DrawList } from '../../src/render/draw-list.ts';
import { drawOnCanvas } from '../../src/render/draw-on-canvas.ts';
import { createPainter } from '../../src/render/pane-painter.ts';
import type { Renderer } from '../../src/render/renderer.ts';
import { resolveTheme, STALE_CSS } from '../../src/render/theme.ts';
import { createWebGlRenderer } from '../../src/render/webgl-renderer.ts';
import { autoRange, PriceAxis, type PriceRange } from '../../src/scale/price-axis.ts';
import { visibleRange, xOfIndex, type View } from '../../src/scale/view.ts';
import * as scales from '../../src/scales.ts';
import { scripts } from '../../src/scripts.ts';
import { compare } from '../../src/compare.ts';
import { contextMenu, customMenuItem } from '../../src/context-menu.ts';
import { customButton } from '../../src/custom-button.ts';
import { customDialog } from '../../src/custom-dialog.ts';
import { customPanel } from '../../src/custom-panel.ts';
import { more } from '../../src/more.ts';
import { navigation } from '../../src/navigation.ts';
import { layouts, layoutStore } from '../../src/layouts.ts';
import { linked } from '../../src/linked.ts';
import { alerts } from '../../src/alerts.ts';
import { builtIntervals } from '../../src/built-intervals.ts';
import { events } from '../../src/events.ts';
import { marketInfo } from '../../src/market-info.ts';
import { FakeClock } from '../helpers/fake-clock.ts';
import { chartSettings } from '../../src/menus/chart-settings.ts';
import { intervalMenu } from '../../src/menus/interval-menu.ts';
import { localAlerts, localLayouts, localSaved, removeLocalData } from '../../src/storage.ts';
import { picture } from '../../src/picture.ts';
import { quote } from '../../src/quote.ts';
import { symbolSearch } from '../../src/symbol-search.ts';
import { dark, light, theme, themes } from '../../src/theme.ts';
import * as types from '../../src/types.ts';
import { view } from '../../src/view.ts';
import { volume } from '../../src/volume.ts';
import { generateBars } from '../helpers/bars.ts';
import { blocks } from '../helpers/blocks.ts';
import { counter } from '../helpers/counter.ts';
import { FakeDatafeed } from '../helpers/fake-datafeed.ts';
import { fakeLater } from '../helpers/fake-later.ts';
import { fakeSearch } from '../helpers/fake-search.ts';
import { manySymbols } from '../helpers/many-symbols.ts';
import { FakeSource } from '../helpers/fake-source.ts';
import { grabLine } from '../helpers/grab-line.ts';
import { inputTaker } from '../helpers/input-taker.ts';
import { logScale, percentScale } from '../helpers/log-scale.ts';
import { marked } from '../helpers/marked.ts';
import { loads, ManyFeed, otherLine } from '../helpers/others.ts';
import { pickable } from '../helpers/pickable.ts';
import { pinned } from '../helpers/pinned.ts';
import { stored } from '../helpers/scripts/stored.ts';
import { study } from '../helpers/study.ts';
import { createRuns } from './runs-page.ts';

const DAY = 86_400_000;

/** Trades, or every chart would ask for a second page in the middle of its test. */
class BusyDatafeed extends FakeDatafeed {
  override trades = true;
}

/** Pure colors, so a pixel tells what was drawn there. */
const colors: types.Theme = {
  background: '#000000',
  grid: '#404040',
  text: '#ffffff',
  up: '#00ff00',
  down: '#ff0000',
  crosshair: '#0000ff',
  fontFamily: 'sans-serif',
};

function pixel(canvas: HTMLCanvasElement, x: number, y: number): number[] {
  return [...canvas.getContext('2d')!.getImageData(x, y, 1, 1).data];
}

/** How many pixels of the canvas are not fully transparent. */
function painted(canvas: HTMLCanvasElement): number {
  if (!canvas.width || !canvas.height) {
    return 0;
  }
  const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
  let found = 0;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i]) {
      found++;
    }
  }
  return found;
}

/** The same text for the same pixels. A PNG is no measure for that: Firefox writes an id into it, which changes when it was idle for three minutes. */
async function pixelsOf(...canvases: HTMLCanvasElement[]): Promise<string> {
  // All of them at once, before anything is drawn again.
  const all = canvases.map((canvas) => {
    const { width, height } = canvas;
    return width && height ? canvas.getContext('2d')!.getImageData(0, 0, width, height).data : new Uint8ClampedArray();
  });
  const digests = await Promise.all(all.map((pixels) => crypto.subtle.digest('SHA-256', pixels)));
  return digests.map((digest, i) => `${canvases[i]!.width} ${new Uint8Array(digest).join(' ')}`).join();
}

/** How many pixels of the canvas have exactly this color. */
function count(canvas: HTMLCanvasElement, hex: string): number {
  if (!canvas.width || !canvas.height) {
    return 0;
  }
  const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
  const wanted = parseInt(hex.slice(1), 16);
  let found = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 255 && ((data[i]! << 16) | (data[i + 1]! << 8) | data[i + 2]!) === wanted) {
      found++;
    }
  }
  return found;
}

/** The theme and the language that a chart has in its list, before the modules of a test. */
interface Look {
  theme?: 'dark' | 'light' | types.Theme; // default: the pure colors
  locale?: string; // default: en-US
}

function modulesOf({ theme: look = colors, locale = 'en-US' }: Look): ModuleEntry[] {
  return [theme(typeof look === 'string' ? { dark, light }[look] : look), language({ locale })];
}

export interface MountOptions extends Look {
  bare?: boolean; // only the modules of the test
  bars?: number; // generated daily bars, unless `pages` is given
  step?: number;
  pages?: (types.Bar[] | 'pending')[];
  width?: number;
  height?: number;
  hidden?: boolean;
  unknownSymbol?: boolean;
  info?: Partial<types.SymbolInfo>;
  priceOffset?: number; // added to every generated price
  chart?: Partial<types.ChartOptions>;
  extraPanes?: number; // each with the closes as a line
}

/** A module that adds these panes, the main one first. */
function panesModule([main, ...extra]: readonly PaneSource[], name = 'panes'): ChartModule {
  return {
    name,
    attach(chart) {
      for (const layer of main?.layers ?? []) {
        chart.main.addLayer(layer);
      }
      for (const { layers, ...options } of extra) {
        const pane = chart.addPane(options);
        for (const layer of layers) {
          pane.addLayer(layer);
        }
      }
    },
  };
}

/** Gives a chart these panes and takes away those it had. */
function setPanes(chart: types.Chart<ModuleEntry>, panes: readonly PaneSource[]): void {
  chart.update({ modules: [panesModule(panes)] });
}

function closeLine(): Layer {
  let bars: readonly types.Bar[] = [];
  return {
    update: (data) => void ({ bars } = data),
    range(from, to) {
      const closes = bars.slice(from, to + 1).map((bar) => bar.close);
      return { min: Math.min(...closes), max: Math.max(...closes) };
    },
    draw(painter, { bars, from, to, x, y }) {
      painter.line(
        bars.slice(from, to + 1).flatMap((bar, i) => [x(from + i), y(bar.close)]),
        2,
        '#ffff00',
      );
    },
  };
}

function mount(options: MountOptions = {}) {
  const { bars = 120, step = DAY, width = 800, height = 500 } = options;
  const box = document.createElement('div');
  Object.assign(box.style, { width: `${width}px`, height: `${height}px`, display: options.hidden ? 'none' : '' });
  document.body.append(box);
  const feed = new BusyDatafeed();
  const shift = options.priceOffset ?? 0;
  const generated = generateBars(bars, { step }).map((bar) => ({
    ...bar,
    open: bar.open + shift,
    high: bar.high + shift,
    low: bar.low + shift,
    close: bar.close + shift,
  }));
  feed.pages = options.pages?.map((page) => (page === 'pending' ? new Promise<types.Bar[]>(() => {}) : page)) ?? [
    generated,
  ];
  Object.assign(feed.info, options.info);
  if (options.unknownSymbol) {
    feed.resolveSymbol = (symbol) => {
      feed.calls.push(`resolve ${symbol}`);
      return Promise.reject(new Error('Unknown symbol'));
    };
  }
  const errors: types.ChartError[] = [];
  const extra = Array.from({ length: options.extraPanes ?? 0 }, () => ({ layers: [closeLine()] }));
  let look = modulesOf(options);
  let own = options.chart?.modules ?? (extra.length ? [panesModule([{ layers: [] }, ...extra])] : undefined);
  const chart = createChart(box, {
    symbol: 'AAPL',
    interval: '1D',
    datafeed: feed,
    onError: (error) => errors.push(error),
    ...options.chart,
    modules: options.bare ? own : [...look, ...(own ?? [])],
  });
  if (!options.bare) {
    const { update } = chart;
    // A test that changes the list keeps the look.
    chart.update = (changes) => {
      if ('modules' in changes) {
        own = changes.modules;
      }
      update.call(chart, 'modules' in changes ? { ...changes, modules: [...look, ...(own ?? [])] } : changes);
    };
  }
  const setLook = (next: Look) => {
    look = modulesOf(next);
    chart.update({ modules: own });
  };
  const canvas = (layer: 'base' | 'overlay') => box.querySelector<HTMLCanvasElement>(`canvas[data-layer=${layer}]`)!;
  return { box, feed, chart, errors, canvas, setLook };
}

/** A black canvas and the painter that a module gets for a pane on it. By default the pane fills the canvas. */
function pane(width: number, height: number, area: Partial<Parameters<typeof createPainter>[1]> = {}) {
  const target = document.createElement('canvas').getContext('2d')!;
  Object.assign(target.canvas, { width, height });
  const list = new DrawList();
  return {
    list,
    painter: createPainter(list, { top: 0, width, height, dpr: 1, ...area }, cssColors()),
    /** Draws the list and returns how to read the red, green, blue and alpha of a pixel. */
    show(renderer: Renderer) {
      renderer.draw(target, width, height, 0xff000000, list);
      const { data } = target.getImageData(0, 0, width, height);
      return (x: number, y: number) => [...data.subarray((y * width + x) * 4, (y * width + x + 1) * 4)];
    },
    canvas: target.canvas,
  };
}

const config = resolveConfig({});
const DEFAULT_VIEW: View = { barWidth: config.view.barWidth, rightOffset: config.view.rightBars };

/** What the renderer does where there is no WebGL. */
const onCanvas: Renderer = { draw: drawOnCanvas, onRestore: () => () => {} };

// Each test is its own composition root: it creates the one renderer of its page.
const harness = {
  scripts,
  stored,
  createRuns,
  createWebGlRenderer,
  onCanvas,
  DrawList,
  cssColors,
  createChart,
  FakeDatafeed: BusyDatafeed,
  generateBars,
  pixel,
  count,
  painted,
  pixelsOf,
  mount,
  panesModule,
  blocks,
  marked,
  study,
  grabLine,
  inputTaker,
  logScale,
  percentScale,
  counter,
  pickable,
  pinned,
  setPanes,
  pane,
  ChartView,
  createChartDom,
  resolveConfig,
  LegendRows,
  legendRows,
  links,
  otherSymbols,
  loads,
  ManyFeed,
  otherLine,
  pricesAt,
  legendLook,
  showQuote,
  resolveTheme,
  STALE_CSS,
  colors,
  theme,
  themes,
  dark,
  light,
  language,
  pl,
  view,
  volume,
  highLow,
  chartTypes,
  scales,
  compare,
  history,
  markets,
  contextMenu,
  customMenuItem,
  customButton,
  customDialog,
  customPanel,
  picture,
  layouts,
  layoutStore,
  localLayouts,
  linked,
  marketInfo,
  alerts,
  builtIntervals,
  events,
  navigation,
  more,
  FakeClock,
  chartSettings,
  drawings,
  trendLine,
  drawingTools: [
    trendLine,
    horizontalLine,
    verticalLine,
    ray,
    horizontalRay,
    arrow,
    channel,
    regressionChannel,
    cyclicLines,
    fibonacci,
    fibonacciExtension,
    fibonacciChannel,
    fibonacciFan,
    fibonacciTimeZones,
    pitchfork,
    rectangle,
    triangle,
    ellipse,
    timeRange,
    path,
    curve,
    brush,
    xabcd,
    headAndShoulders,
    elliottImpulse,
    elliottCorrection,
    longPosition,
    shortPosition,
    measure,
    text,
    callout,
    priceLabel,
    arrowUp,
    arrowDown,
  ],
  intervalMenu,
  localAlerts,
  localSaved,
  removeLocalData,
  quote,
  symbolSearch,
  SearchField,
  SEARCH_DEFAULTS,
  readMatches,
  fakeSearch,
  manySymbols,
  menuButton,
  openMenu,
  openValueForm,
  fromRow,
  createMenu,
  Catalog,
  fakeLater,
  FakeSource,
  autoRange: (bars: readonly types.Bar[], from: number, to: number, tickSize: number) =>
    autoRange(bars, from, to, tickSize, priceMargin(config)),
  DEFAULT_VIEW,
  visibleRange,
  xOfIndex,
  yOfPrice: (range: PriceRange, height: number, price: number) => new PriceAxis(range, height).y(price),
  ...indicators,
  indicatorSets,
  volumeStudies,
  ...types,
};

declare global {
  interface Window {
    harness: typeof harness;
    chart: ReturnType<typeof mount>; // the chart under test
    charts: ReturnType<typeof mount>[];
  }
}

window.harness = harness;
