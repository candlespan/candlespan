import { area, bars, baseline, candles, chartType, heikinAshi, hollowCandles, line } from '../../src/chart-types.ts';
import { priceScale } from '../../src/scales.ts';
import { volume } from '../../src/volume.ts';
import { generateBars } from '../helpers/bars.ts';
import { checkVisibleBars } from './checks.ts';
import { measure, until } from './measure.ts';
import { datafeed, openChart } from './setup.ts';

// What each chart type costs while a chart with 3,000 visible bars is panned, and candles on a logarithm.

const VISIBLE = 3000;

async function each(id: string, scale: 'linear' | 'logarithmic') {
  const types = chartType({
    available: [candles, bars, line, area, hollowCandles, heikinAshi, baseline],
    // Prices of every bar on both sides.
    initial: id === 'baseline' ? { id, level: { symbol: 'PERF', price: 100 } } : { id },
  });
  const chart = openChart('1600px', '900px', {
    datafeed: datafeed(generateBars(5000)),
    modules: [volume(), types, priceScale({ initial: { scale } })],
    onError: (error) => {
      throw error;
    },
  });
  await chart.ready();
  await until(() => chart.picture.layout?.visible != null);
  chart.viewState.view = chart.viewState.shown = { barWidth: chart.picture.layout!.width / VISIBLE, rightOffset: 5 };
  let steps = 0;
  const { jsP95, fps } = await measure([chart], () => void chart.controls.panBy(steps++ % 60 < 30 ? 4 : -4, 0));
  checkVisibleBars(chart, VISIBLE);
  const { chartType: type, scale: shown } = chart.state;
  if (type !== id || shown !== scale) {
    throw new Error(`the chart shows ${type} on a ${shown} scale and not ${id} on a ${scale} one`);
  }
  chart.destroy();
  document.body.replaceChildren();
  return { type, scale, jsP95, fps };
}

/** As in compared.ts: without the painting, which takes most of a frame where there is no graphics card. */
if (new URLSearchParams(location.search).get('paint') === 'no') {
  WebGL2RenderingContext.prototype.drawArraysInstanced = () => {};
}

async function runAll() {
  const results = [];
  for (const type of ['candles', 'bars', 'line', 'area', 'hollow-candles', 'heikin-ashi', 'baseline']) {
    results.push(await each(type, 'linear'));
  }
  results.push(await each('candles', 'logarithmic'));
  return { results };
}

const result = await runAll().catch((error: Error) => ({ error: `${error.message}\n${error.stack}` }));
void fetch(`/result${location.search}`, { method: 'POST', body: JSON.stringify(result) });
