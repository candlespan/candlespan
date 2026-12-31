import { compare } from '../../src/compare.ts';
import { volume } from '../../src/volume.ts';
import type { Datafeed } from '../../src/types.ts';
import { generateBars } from '../helpers/bars.ts';
import { checkLive, checkVisibleBars } from './checks.ts';
import { measure, until } from './measure.ts';
import { datafeed, openChart, type OpenedChart, type Tick } from './setup.ts';

// What compared symbols cost: the same chart without one, and with 1, 3 and 6.

const LOADED = 5000;
const names = (count: number) => Array.from({ length: count }, (_, i) => `OTHER${i}`);

/** `visible`: how many bars are in view. */
async function open(count: number, visible: number): Promise<{ chart: OpenedChart; tickAll(): void }> {
  const ticks: Tick[] = [];
  const bars = generateBars(LOADED);
  const feeds = new Map<string, Datafeed>();
  const feedOf = (symbol: string) => {
    const known = feeds.get(symbol) ?? datafeed(bars, (tick) => (ticks.push(tick), () => {}));
    feeds.set(symbol, known);
    return known;
  };
  const chart = openChart('1600px', '900px', {
    datafeed: {
      resolveSymbol: (symbol, signal) => feedOf(symbol).resolveSymbol(symbol, signal),
      getBars: (request, signal) => feedOf(request.symbol.id).getBars(request, signal),
      subscribeBars: (request, handlers) => feedOf(request.symbol.id).subscribeBars(request, handlers),
    },
    modules: [volume(), compare({ max: 10, initial: names(count).map((symbol) => ({ symbol })) })],
    onError: (error) => {
      throw error;
    },
  });
  await chart.ready();
  await until(() => ticks.length === count + 1 && chart.picture.layout?.visible != null);
  const view = { barWidth: chart.picture.layout!.width / visible, rightOffset: 5 };
  chart.viewState.view = chart.viewState.shown = view;
  return { chart, tickAll: () => ticks.forEach((tick) => tick(false)) };
}

async function each(count: number, visible: number) {
  const { chart, tickAll } = await open(count, visible);
  // A price of every symbol in every frame, which no market does.
  const live = await measure([chart], tickAll);
  checkLive(chart, LOADED);
  checkVisibleBars(chart, visible);
  let steps = 0;
  const panning = await measure([chart], () => void chart.controls.panBy(steps++ % 60 < 30 ? 4 : -4, 0));
  chart.destroy();
  document.body.replaceChildren();
  return {
    symbols: count,
    visible,
    live: live.jsP95,
    liveFps: live.fps,
    panning: panning.jsP95,
    panningFps: panning.fps,
  };
}

/**
 * Without a graphics card, as in a container, the browser draws by itself, and that takes most of a frame. `?paint=no` leaves
 * out the painting alone: what is left is what our code costs.
 */
if (new URLSearchParams(location.search).get('paint') === 'no') {
  WebGL2RenderingContext.prototype.drawArraysInstanced = () => {};
}

async function runAll() {
  const results = [];
  const only = new URLSearchParams(location.search).get('only');
  if (only) {
    return { results: [await each(...(only.split(',').map(Number) as [number, number]))] };
  }
  for (const visible of [200, 4900]) {
    for (const count of [0, 1, 3, 6]) {
      results.push(await each(count, visible));
    }
  }
  return { results };
}

const result = await runAll().catch((error: Error) => ({ error: `${error.message}\n${error.stack}` }));
void fetch(`/result${location.search}`, { method: 'POST', body: JSON.stringify(result) });
