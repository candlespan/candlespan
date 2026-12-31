// What rows of a script cost beside the candles.
import { indicators } from '../../src/indicators.ts';
import { scripts } from '../../src/scripts.ts';
import { generateBars } from '../helpers/bars.ts';
import { stored } from '../helpers/scripts/stored.ts';
import { slowEma } from '../helpers/slow-indicators.ts';
import { checkLayers, checkVisibleBars } from './checks.ts';
import { measure, until } from './measure.ts';
import { close, openWide, VISIBLE, type OnError } from './scenarios.ts';
import { datafeed, type Tick } from './setup.ts';

// Not the 50,000 of the limit: then nobody knows whether there are more, and the script does not run.
const SCRIPT_BARS = 49_900;
const FAST = [10, 11, 12, 13];
const middle = (times: readonly number[], part = 0.5) =>
  [...times].sort((a, b) => a - b)[Math.floor(times.length * part)] ?? NaN;

/** A price every 100 ms on a chart with a row of "Two averages" for each of these lengths. */
async function pricesWith(onError: OnError, lengths: readonly number[]) {
  const bars = generateBars(SCRIPT_BARS);
  const newest = SCRIPT_BARS - 1;
  let tick!: Tick;
  let begin = 0;
  const mine = scripts({
    sandbox: '/sandbox.html',
    onError: onError as (error: unknown) => void,
    storage: { load: async () => [stored()] },
    crashNote: { read: () => null, write: () => void (begin ||= performance.now()) },
  });
  const chart = await openWide({
    datafeed: datafeed(bars, (send) => {
      tick = send;
      return () => {};
    }),
    modules: [
      indicators({
        available: [mine],
        initial: lengths.map((fast) => ({ id: 'script:4f1c' as const, inputs: { fast } })),
      }),
    ],
    onError,
  });
  const rows = () =>
    chart.host.panes[0]!.layers.filter((layer) => layer.legend?.(newest)?.label.startsWith('Two averages'));
  /** The larger one of the two numbers of each row, null for a dash. */
  const shown = () => rows().map((layer) => layer.range!(newest, newest)?.max ?? null);
  const allShown = () => until(() => shown().every((value) => value !== null));
  await until(() => rows().length === lengths.length);
  await allShown();
  const firstNumber = performance.now() - begin;

  // The averages before the newest bar, so it is known which price a number belongs to.
  const closes = bars.slice(0, -1).map(({ close }) => close);
  const before = lengths.map((fast) => [fast, 30].map((length) => [length, slowEma(closes, length).at(-1)!] as const));
  const prices: { readonly at: number; readonly close: number }[] = [];
  const seen = lengths.map(() => -1);
  const [costs, ages]: [number[], number[]] = [[], []];
  let spent = 0; // on a price whose frame has not come yet
  const draw = chart.picture.draw.bind(chart.picture);
  chart.picture.draw = () => {
    const start = performance.now();
    draw();
    const end = performance.now();
    if (spent) {
      costs.push(spent + end - start);
    }
    spent = 0;
    shown().forEach((value, row) => {
      const its = prices.findIndex(({ close }, i) => {
        const now = before[row]!.map(([length, old]) => old + ((close - old) * 2) / (length + 1));
        return i > seen[row]! && value !== null && Math.abs(Math.max(...now) - value) < 1e-9;
      });
      if (its < 0) {
        return;
      }
      seen[row] = its;
      ages.push(end - prices[its]!.at);
    });
  };
  const { fps } = await measure([chart], (time) => {
    if (time < prices.length * 100) {
      return;
    }
    const at = performance.now();
    tick(false);
    spent = performance.now() - at;
    prices.push({ at, close: chart.loader.bars.at(-1)!.close });
  });
  if (ages.length < (prices.length * lengths.length) / 2) {
    throw new Error(`only ${ages.length} numbers came for ${prices.length} prices`);
  }

  const changes: number[] = [];
  for (let i = 0; i < 8 && lengths.length; i++) {
    chart.update({ symbol: `PERF${i}` });
    await until(() => chart.state.info?.id === `PERF${i}` && chart.loader.bars.length === SCRIPT_BARS);
    const start = performance.now();
    await allShown();
    changes.push(performance.now() - start);
  }
  checkVisibleBars(chart, VISIBLE);
  checkLayers(chart, Object.fromEntries(lengths.map((fast) => [`Two averages ${fast} 30 · script`, 2])));
  close(chart);
  mine.destroy();
  return { fps, price: middle(costs), firstNumber, ages, anotherSymbol: middle(changes) };
}

/** Four rows of a script against the same chart with nothing but the candles. Milliseconds, and `fps`. */
export async function scriptRows(onError: OnError): Promise<Record<string, number>> {
  const candles = await pricesWith(onError, []);
  const { ages, ...rows } = await pricesWith(onError, FAST);
  const result = {
    pricePerRow: (rows.price - candles.price) / FAST.length,
    ...rows,
    priceOfCandles: candles.price,
    fpsOfCandles: candles.fps,
    shownAfter: middle(ages),
    shownAfterP95: middle(ages, 0.95),
  };
  return Object.fromEntries(Object.entries(result).map(([name, value]) => [name, Math.round(value * 10) / 10]));
}
