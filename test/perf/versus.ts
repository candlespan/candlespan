import { CandlestickSeries, createChart, type UTCTimestamp } from 'lightweight-charts';
import type { Bar } from '../../src/types.ts';
import { generateBars } from '../helpers/bars.ts';
import { checkVisibleBars } from './checks.ts';
import { until } from './measure.ts';
import { datafeed, openChart, type Tick } from './setup.ts';

// The same candles, size and steps in Candlespan and in Lightweight Charts, each with its own defaults, at the frame rate of the
// screen. Not without that limit: Chromium then pauses for 0.1 to 1 second now and then, in the frames of either one.

const LOADED = [10_000, 100_000];
const ROUNDS = 3;
const DURATION = 1000;
const WARMUP = 200;
/** Lightweight Charts stops to zoom out at 3000 bars here, and so do we. */
const VISIBLE = [200, 2800];
const SIZE = { width: '1600px', height: '900px' };

interface Subject {
  /** To older bars, or back. */
  pan(isBack: boolean): void;
  /** Another price for the newest bar. */
  tick(): void;
  /** Throws unless so many bars are in view. */
  check(): void;
  destroy(): void;
}

const changed = (last: Bar, ticks: number): Bar => {
  const close = last.open + Math.sin(ticks);
  return { ...last, close, high: Math.max(last.high, close), low: Math.min(last.low, close) };
};

async function candlespan(bars: readonly Bar[], visible: number): Promise<Subject> {
  let tick!: Tick;
  const chart = openChart(SIZE.width, SIZE.height, {
    datafeed: datafeed(bars, (send) => ((tick = send), () => {})),
    view: { maxBars: false },
    onError: (error) => {
      throw error;
    },
  });
  await chart.ready();
  await until(() => chart.picture.layout?.visible != null);
  const view = { barWidth: chart.picture.layout!.width / visible, rightOffset: 0 };
  chart.viewState.view = chart.viewState.shown = view;
  return {
    pan: (isBack) => void chart.controls.panBy(isBack ? -4 : 4, 0),
    tick: () => tick(false),
    check: () => void checkVisibleBars(chart, visible),
    destroy: () => chart.destroy(),
  };
}

async function lightweightCharts(bars: readonly Bar[], visible: number): Promise<Subject> {
  const box = document.body.appendChild(document.createElement('div'));
  Object.assign(box.style, SIZE);
  const chart = createChart(box, { autoSize: true });
  const series = chart.addSeries(CandlestickSeries);
  const inSeconds = (bar: Bar) => ({ ...bar, time: (bar.time / 1000) as UTCTimestamp });
  series.setData(bars.map(inSeconds));
  await until(() => chart.timeScale().width() > 0);
  const spacing = chart.timeScale().width() / visible;
  chart.timeScale().applyOptions({ barSpacing: spacing, rightOffset: 0 });
  let position = 0;
  let ticks = 0;
  return {
    pan(isBack) {
      position += (isBack ? 4 : -4) / spacing;
      chart.timeScale().scrollToPosition(position, false);
    },
    tick: () => series.update(inSeconds(changed(bars.at(-1)!, ++ticks))),
    check() {
      const range = chart.timeScale().getVisibleLogicalRange()!;
      const count = Math.min(range.to, bars.length - 1) - range.from;
      if (Math.abs(count - visible) > visible * 0.05) {
        throw new Error(`${count} bars are visible and not ${visible}`);
      }
    },
    destroy: () => chart.remove(),
  };
}

const SUBJECTS = { candlespan, lightweightCharts };

// Both draw in frames that they ask the window for, so this times them without a look inside.
let spent = 0;
const ask = window.requestAnimationFrame.bind(window);
window.requestAnimationFrame = (run) =>
  ask((time) => {
    const before = performance.now();
    run(time);
    spent += performance.now() - before;
  });
const frame = () => new Promise<number>(ask);

const middle = (values: number[], share = 0.5) => [...values].sort((a, b) => a - b)[Math.floor(values.length * share)]!;
const round = (value: number) => Math.round(value * 10) / 10;

async function measure(step: (frames: number) => void) {
  for (const start = await frame(); (await frame()) - start < WARMUP;) {
    step(0);
  }
  const js: number[] = [];
  const start = await frame();
  let now = start;
  while (now - start < DURATION) {
    spent = 0;
    const before = performance.now();
    step(js.length);
    const stepped = performance.now() - before;
    now = await frame();
    js.push(stepped + spent);
  }
  // The mean, because the clock of Firefox has steps of a millisecond.
  return {
    fps: (js.length / (now - start)) * 1000,
    js: js.reduce((sum, each) => sum + each, 0) / js.length,
    jsP95: middle(js, 0.95),
  };
}

type Result = Awaited<ReturnType<typeof measure>>;

async function runAll() {
  const found = new Map<string, Result[]>();
  const add = (name: string, result: Result) => found.set(name, [...(found.get(name) ?? []), result]);
  const cases = LOADED.flatMap((loaded) => VISIBLE.map((visible) => ({ bars: generateBars(loaded), visible })));
  for (let i = 0; i < ROUNDS; i++) {
    for (const { bars, visible } of cases) {
      const names = Object.keys(SUBJECTS) as (keyof typeof SUBJECTS)[];
      // By turns, so that a machine that slows down or is busy does it to both.
      for (const name of i % 2 ? names.reverse() : names) {
        const subject = await SUBJECTS[name](bars, visible);
        const of = `${visible} of ${bars.length} bars, ${name}`;
        add(`price, ${of}`, await measure(() => subject.tick()));
        subject.check();
        add(`pan, ${of}`, await measure((frames) => subject.pan(frames % 60 >= 30)));
        subject.check();
        subject.destroy();
        document.body.replaceChildren();
      }
    }
  }
  const rows = [...found].map(([name, results]) => {
    const of = (key: keyof Result) => round(middle(results.map((result) => result[key])));
    return [name, { fps: of('fps'), js: of('js'), jsP95: of('jsP95'), jsOfRounds: results.map(({ js }) => round(js)) }];
  });
  return { dpr: devicePixelRatio, ...Object.fromEntries(rows) };
}

const result = await runAll().catch((error: Error) => ({ error: `${error.message}\n${error.stack}` }));
void fetch(`/result${location.search}`, { method: 'POST', body: JSON.stringify(result) });
