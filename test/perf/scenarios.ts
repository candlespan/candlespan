import { ema, indicators, macd, rsi, sma, type Indicator, type LaterIndicator } from '../../src/indicators.ts';
import { volume } from '../../src/volume.ts';
import { generateBars } from '../helpers/bars.ts';
import { checkLayers, checkLive, checkVisibleBars } from './checks.ts';
import { DURATION, measure, until } from './measure.ts';
import { datafeed, openChart, type OpenedChart, type Options, type Tick } from './setup.ts';

export type OnError = NonNullable<Options['onError']>;

const LOADED = 100_000;
export const VISIBLE = 5000;

const INDICATORS: readonly Indicator[] = [sma, ema, rsi, macd];

/** `isOwn`: as those that a page has written, which are calculated over all bars again. */
const modules = (onValues = () => {}, isOwn = false) => [
  volume(),
  indicators({
    available: INDICATORS.map((indicator): Indicator => ({
      ...indicator,
      // It is asked once for each time that the values are calculated. Around `calculate` it would be one of a page.
      warmup: (...given) => (onValues(), indicator.warmup(...given)),
      ...(isOwn && { calculate: (...given) => indicator.calculate(...given) }),
    })),
    initial: [
      { id: 'sma', inputs: { length: 20 } },
      { id: 'ema', inputs: { length: 50 } },
      { id: 'rsi' },
      { id: 'macd' },
    ],
  }),
];
/** What they show, as the legend names it, and in how many plots. At this zoom three bars share a column of the volume. */
const LAYERS = { Volume: 0.3, 'SMA 20': 1, 'EMA 50': 1, 'RSI 14': 1, 'MACD 12 26 9': 3 };

export async function openWide(options: Options): Promise<OpenedChart> {
  // Otherwise the chart lets all bars above 50,000 go.
  const chart = openChart('1600px', '900px', { ...options, view: { maxBars: false } });
  await chart.ready();
  await until(() => chart.picture.layout?.visible != null);
  // Zooming stops at 0.5 px a bar, about 3,000 bars here, so the view is set directly.
  const view = { barWidth: chart.picture.layout!.width / VISIBLE, rightOffset: 5 };
  chart.viewState.view = chart.viewState.shown = view;
  return chart;
}

export function close(...charts: OpenedChart[]): void {
  charts.forEach((chart) => chart.destroy());
  document.body.replaceChildren();
}

export async function panning(onError: OnError, withModules = false) {
  const chart = await openWide({
    datafeed: datafeed(generateBars(LOADED)),
    modules: withModules ? modules() : [],
    onError,
  });
  let steps = 0;
  const { measured, ...result } = await measure([chart], () => {
    // To older bars and back, counted in frames: by time, a slow first half would end to the right of the newest bar.
    const direction = steps++ % 120 < 60 ? 1 : -1;
    if (!chart.controls.panBy(direction * 4, 0)) {
      throw new Error('the chart did not move');
    }
  });
  const visibleBars = checkVisibleBars(chart, VISIBLE);
  if (withModules) {
    checkLayers(chart, LAYERS);
  }
  close(chart);
  return { dpr: devicePixelRatio, visibleBars, ...result };
}

export async function eightLiveCharts(onError: OnError) {
  const everyTenthOpensBar = (tick: Tick) => {
    let ticks = 0;
    const timer = setInterval(() => tick(++ticks % 10 === 0), 100);
    return () => clearInterval(timer);
  };
  const charts = Array.from({ length: 8 }, () =>
    openChart('25vw', '50vh', { datafeed: datafeed(generateBars(1000), everyTenthOpensBar), onError }),
  );
  await until(() => charts.every((chart) => chart.picture.layout?.visible));
  // Nothing but drawing is timed here: the bars arrive on the datafeed's own timers.
  const { jsP95: drawJsP95, measured, ...result } = await measure(charts, () => {});
  if (charts.some((chart) => checkLive(chart, 1000) < 1)) {
    throw new Error('a chart got no new bar');
  }
  close(...charts);
  return { ...result, drawJsP95 };
}

/** All that one live tick costs, with the frame that shows it. The next one comes as soon as that is drawn. */
export async function liveTick(onError: OnError, opensBar: boolean, isOwn = false) {
  let tick!: Tick;
  let calculated = 0;
  const chart = await openWide({
    datafeed: datafeed(generateBars(LOADED), (send) => {
      tick = send;
      return () => {};
    }),
    modules: modules(() => calculated++, isOwn),
    onError,
  });
  let ticks = 0;
  const { jsP95, measured } = await measure([chart], () => {
    if (!ticks) {
      calculated = 0; // what was calculated before is not for a tick
    }
    tick(opensBar);
    ticks++;
  });
  if (measured !== ticks) {
    throw new Error(`only ${measured} of ${ticks} ticks were drawn`);
  }
  // Without this most of the work could be missing, and the number would only look better.
  if (calculated !== ticks * INDICATORS.length) {
    throw new Error(`${ticks} ticks calculated ${calculated} indicators`);
  }
  const opened = checkLive(chart, LOADED);
  if (opened !== (opensBar ? ticks : 0)) {
    throw new Error(`${ticks} ticks opened ${opened} bars`);
  }
  const visibleBars = checkVisibleBars(chart, VISIBLE);
  checkLayers(chart, LAYERS);
  close(chart);
  return { loadedBars: LOADED, visibleBars, ticks, jsP95 };
}

const ROWS = [1, 2, 3, 4];
const ANSWERS_AFTER = 50;
const PRICE_EVERY = 100;

/** What one price costs, from the event to the end of its frame, in a chart with these studies. */
async function livePrices(onError: OnError, rows: readonly number[]) {
  let tick!: Tick;
  let answers = 0;
  const flow: LaterIndicator = {
    id: 'flow',
    name: 'Flow',
    pane: 'main',
    runs: 'price',
    plots: { value: { type: 'line', color: 'color' } },
    inputs: {
      length: { type: 'integer', label: 'Length', default: 1 },
      color: { type: 'color', label: 'Color', default: '#ff00ff' },
    },
    async run({ bars, known = 0 }) {
      await new Promise((resolve) => setTimeout(resolve, ANSWERS_AFTER));
      answers++;
      return { type: 'values', values: { value: bars.slice(known).map(({ close }) => close) }, from: known, warmup: 0 };
    },
  };
  const chart = await openWide({
    datafeed: datafeed(generateBars(LOADED), (send) => {
      tick = send;
      return () => {};
    }),
    modules: [indicators({ available: [flow], initial: rows.map((length) => ({ id: 'flow', inputs: { length } })) })],
    onError,
  });
  await until(() => answers >= rows.length);

  const prices: number[] = [];
  let spent = 0; // on a price whose frame has not come yet
  const draw = chart.picture.draw.bind(chart.picture);
  chart.picture.draw = () => {
    const before = performance.now();
    draw();
    if (spent) {
      prices.push(spent + performance.now() - before);
    }
    spent = 0;
  };
  answers = 0;
  let last = -Infinity;
  const { jsP95 } = await measure([chart], (time) => {
    if (time - last < PRICE_EVERY) {
      return;
    }
    last = time;
    const before = performance.now();
    tick(false);
    spent = performance.now() - before;
  });
  const perSecond = answers / (DURATION / 1000);
  checkLive(chart, LOADED);
  const numbers = chart.host.panes[0]!.layers.filter((layer) =>
    /\d/.test(layer.legend?.(LOADED - 1)?.values[0]?.text ?? ''),
  );
  if (numbers.length !== rows.length) {
    throw new Error(`only ${numbers.length} of ${rows.length} rows have a number`);
  }
  checkLayers(chart, Object.fromEntries(rows.map((length) => [`Flow ${length}`, 1])));
  close(chart);
  const median = prices.sort((a, b) => a - b)[prices.length >> 1]!;
  return { price: median, jsP95, answersPerRowAndSecond: perSecond / rows.length };
}

/** Four studies of a server, against the same chart with nothing but the candles. Milliseconds. */
export async function laterStudies(onError: OnError): Promise<Record<string, number>> {
  const candles = await livePrices(onError, []);
  const studies = await livePrices(onError, ROWS);
  const { answersPerRowAndSecond } = studies;
  if (!(answersPerRowAndSecond >= 5)) {
    throw new Error(`only ${answersPerRowAndSecond} answers a second came for each row`);
  }
  return {
    pricePerRow: (studies.price - candles.price) / ROWS.length,
    price: studies.price,
    priceOfCandles: candles.price,
    jsP95: studies.jsP95,
    jsP95OfCandles: candles.jsP95,
    answersPerRowAndSecond,
  };
}
