// The whole way of a price, from the datafeed to the values: what a layer hears of the bars before the change is true, and each value is
// that of a calculation over all bars. Only the frame is ours, as in ChartPicture.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { BarSnapshot } from '../../../src/bar-snapshot.ts';
import { LayerData } from '../../../src/chart/layer-data.ts';
import { FormatFailure } from '../../../src/chart/price-format.ts';
import { Loader } from '../../../src/data/loader.ts';
import { SwitchingLoader } from '../../../src/data/switching-loader.ts';
import { builtIn } from '../../../src/indicators.ts';
import type { Indicator } from '../../../src/indicators/define.ts';
import { ValuesNow, type Data } from '../../../src/indicators/values-now.ts';
import type { Layer, ModuleChart } from '../../../src/module-types.ts';
import type { Bar, Datafeed, Interval, LiveHandlers } from '../../../src/types.ts';
import { FakeChart, fakeModule } from '../../helpers/fake-module.ts';
import { coarse, generateBars } from '../../helpers/bars.ts';
import { numbers } from '../../helpers/numbers.ts';
import { differenceOf, drawnBy, inputsOf } from '../../helpers/same-values.ts';

const MINUTE = 60_000;
const START = Date.UTC(2026, 9, 30, 12);
type Pick = (from: number, to: number) => number;

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** A market that goes on, and all that a datafeed can do wrong. */
class Market implements Datafeed {
  readonly past: Bar[];
  private readonly pick: Pick;
  private readonly coming: Bar[];
  private readonly handlers = new Set<LiveHandlers>();
  trouble = 0; // so many of ten requests fail, or have a page that ends too early
  isSilent = false;

  constructor(seed: number, pick: Pick) {
    const bars = generateBars(1500, { seed, step: MINUTE, start: START });
    const all = seed % 2 ? coarse(bars) : bars;
    this.pick = pick;
    this.past = all.slice(0, 700);
    this.coming = all.slice(700);
  }

  async resolveSymbol(name: string) {
    return { id: name, name, tickSize: 0.01, timezone: 'America/New_York', intervals: ['1m', '5m'] as Interval[] };
  }

  async getBars({ before = Infinity, limit = 0 }: { before?: number; limit?: number }): Promise<Bar[]> {
    const { pick, trouble } = this;
    await new Promise((resolve) => setTimeout(resolve, pick(0, 1) * pick(0, 3000)));
    if (pick(1, 10) <= trouble) {
      throw new Error('down');
    }
    const known = this.past.filter(({ time }) => time < before);
    const end = before === Infinity && pick(1, 10) <= trouble ? known.length - pick(1, 4) : known.length;
    return known.slice(Math.max(0, end - Math.min(limit, pick(40, 150))), end);
  }

  subscribeBars(_: unknown, handlers: LiveHandlers) {
    this.handlers.add(handlers);
    return () => void this.handlers.delete(handlers);
  }

  tell(act: (handlers: LiveHandlers) => void): void {
    if (!this.isSilent) {
      for (const each of [...this.handlers]) {
        act(each);
      }
    }
  }

  /** Another price of the bar that is `back` before the newest one. */
  price(back: number, isTold: boolean, closed = false): void {
    const at = this.past.length - 1 - back;
    const { high, low, volume = 0, ...bar } = this.past[at]!;
    const close = closed ? bar.close : Math.round((low + ((high - low + 1) * this.pick(0, 120)) / 100) * 100) / 100;
    this.past[at] = {
      ...bar,
      close,
      high: Math.max(high, close),
      low: Math.min(low, close),
      volume: closed ? volume : volume + this.pick(1, 9),
      ...(closed && { closed }),
    };
    const changed = this.past[at];
    if (isTold) {
      this.tell(({ onBar }) => onBar(changed));
    }
  }

  next(isTold: boolean): void {
    const bar = this.coming.shift();
    if (!bar) {
      return;
    }
    this.past.push(bar);
    if (isTold) {
      this.tell(({ onBar }) => onBar(bar));
    }
  }
}

/** One indicator in a chart twice, calculated as ours and as one of a page, of which nothing is known. */
function watched(indicator: Indicator, pick: Pick, isBroken: () => boolean) {
  const plain = {
    ...indicator,
    calculate: (...given: Parameters<Indicator['calculate']>) => indicator.calculate(...given),
  };
  const inputs = inputsOf(indicator, pick);
  const [live, full] = [indicator, plain].map((each) => new ValuesNow(each, inputs, () => {})) as [
    ValuesNow,
    ValuesNow,
  ];
  let before: readonly Bar[] = [];
  const seen = { updates: 0, hints: 0, wrong: null as string | null };
  const layer: Layer = {
    update(data: Data) {
      const { bars, changedFrom = 0 } = data;
      const isTrue =
        Number.isInteger(changedFrom) &&
        changedFrom >= 0 &&
        changedFrom <= Math.min(before.length, bars.length) &&
        before.slice(0, changedFrom).every((bar, i) => bar === bars[i]);
      if (!isTrue) {
        seen.wrong ??= `${changedFrom} is no true index, with ${before.length} and then ${bars.length} bars`;
      }
      before = bars;
      seen.updates++;
      if (changedFrom) {
        seen.hints++;
      }
      if (isBroken()) {
        throw new FormatFailure(new Error('no such currency'), '1');
      }
      for (const each of [live, full]) {
        each.update(data);
      }
    },
    draw() {},
  };
  const check = () => seen.wrong ?? differenceOf(drawnBy(live, indicator), drawnBy(full, indicator));
  return { layer, check, seen, indicator };
}

async function run(seed: number, studied: readonly Indicator[], steps: number) {
  const pick = numbers(seed * 7 + 3);
  let market = new Market(seed, pick);
  const [layerData, snapshot, chart] = [new LayerData(), new BarSnapshot(), new FakeChart()];
  let interval: Interval = '1m';
  let isBroken = false;
  const loader = new SwitchingLoader((datafeed, events) => new Loader(datafeed, events), market, {
    onBars: (_, from) => (layerData.changed(), snapshot.invalidate(from)),
    onState() {},
    onError() {},
    onReplace: () => layerData.changed(),
    oldestNeeded: () => loader.bars.at(-pick(1, 200))?.time ?? Infinity,
  });
  const layers = studied.map((indicator) => watched(indicator, pick, () => isBroken && pick(0, 2) === 0));
  const [first, ...others] = layers;
  let pane!: ModuleChart['main'];
  const takeOff = new Map<(typeof layers)[number], () => void>();
  const toggle = (each: (typeof layers)[number]) => {
    const end = takeOff.get(each);
    if (end) {
      end();
    }
    takeOff[end ? 'delete' : 'set'](each, end ?? pane.addLayer(each.layer));
  };
  // One that takes another one off and puts it on again while they hear of the bars.
  const restless: Layer = {
    update() {
      const some = others[pick(0, others.length - 1)]!;
      if (pick(0, 9) === 0) {
        toggle(some);
      }
      if (pick(0, 9) === 0) {
        queueMicrotask(() => toggle(some));
      }
      if (pick(0, 19) === 0) {
        market.price(0, true);
      }
    },
    draw() {},
  };
  chart.host.set([
    fakeModule('studies', ({ main }) => {
      pane = main;
      main.addLayer(restless);
      for (const each of layers) {
        toggle(each);
      }
    }),
  ]);

  const frame = () => {
    const { bars: list, symbol, complete } = loader;
    const bars = snapshot.read(list);
    try {
      layerData.update(
        chart.host.panes,
        bars.length ? { bars, symbol: symbol!, complete, interval, changedFrom: snapshot.changedFrom } : null,
      );
    } catch (error) {
      if (!(error instanceof FormatFailure)) {
        throw error;
      }
      return layerData.retry();
    }
    // Only those that the chart would draw now.
    for (const each of bars.length ? takeOff.keys() : []) {
      const difference = each.seen.wrong ?? (pick(0, 3) ? each.check() : null);
      if (difference) {
        expect.fail(
          `seed ${seed}, ${each.indicator.id}, ${bars.length} bars, after ${past.slice(-8).join(', ')}: ${difference}`,
        );
      }
    }
  };
  const load = () => {
    layerData.cleared();
    loader.load(pick(0, 1) ? 'AAPL' : 'MSFT', interval);
  };
  const rare: Readonly<Record<string, () => void>> = {
    'a late price': () => market.price(pick(1, 5), true),
    'an old bar is closed': () => market.price(pick(1, 3), true, true),
    'a correction that nobody tells of': () => market.price(pick(1, 60), false),
    'bars that are not told': () => {
      for (let i = pick(1, 40); i > 0; i--) {
        market.next(false);
      }
    },
    'no bar': () =>
      market.tell(({ onBar }) => {
        for (let i = pick(1, 4); i > 0; i--) {
          onBar({ time: NaN } as Bar);
        }
      }),
    disconnect: () => market.tell(({ onDisconnect }) => onDisconnect()),
    reconnect: () => market.tell(({ onReconnect }) => onReconnect()),
    trouble: () => void (market.trouble = pick(0, 1) * pick(2, 10)),
    silence: () => void (market.isSilent = !market.isSilent),
    'older bars': () => loader.needOlder(),
    'the oldest go': () => {
      if (loader.bars.length > 30) {
        loader.dropOldest(pick(1, loader.bars.length - 20));
      }
    },
    'one comes and the oldest goes': () => {
      market.next(true);
      if (loader.bars.length > 30) {
        loader.dropOldest(1);
      }
    },
    reload: () => loader.reload(),
    'another datafeed': () => loader.reload((market = new Market(seed + pick(0, 1), pick))),
    load,
    interval: () => {
      interval = interval === '1m' ? '5m' : '1m';
      load();
    },
    'a layer comes or goes': () => toggle(others[pick(0, others.length - 1)]!),
    'told again': () => layerData.tellAgain(chart.host.panes.flatMap((each) => each.layers).slice(pick(0, 2))),
    'the format fails or works': () => {
      isBroken = !isBroken;
      layerData.retry();
    },
  };
  const names = Object.keys(rare);
  const past: string[] = [];
  load();
  await vi.advanceTimersByTimeAsync(4000);
  for (let i = 0; i < steps; i++) {
    const roll = pick(0, 19);
    const name = roll < 9 ? 'price' : roll < 15 ? 'next' : roll < 16 ? 'closes' : names[pick(0, names.length - 1)]!;
    past.push(name);
    if (name === 'price') {
      market.price(0, true);
    } else if (name === 'next') {
      market.next(true);
    } else if (name === 'closes') {
      market.price(0, true, true);
    } else {
      rare[name]!();
    }
    // Several changes in one frame, or a frame with none.
    if (pick(0, 2)) {
      frame();
    }
    if (pick(0, 3) === 0) {
      await vi.advanceTimersByTimeAsync(pick(0, 3) ? pick(0, 900) : pick(1000, 70_000));
    }
  }
  loader.destroy();
  return first!.seen;
}

test.each(Array.from({ length: 12 }, (_, i) => i + 1))(
  'whatever a datafeed does, the values are those of all bars, and what is said of the bars before the change is true: seed %i',
  async (seed) => {
    // Each indicator with two of the seeds.
    const studied = builtIn.filter((_, i) => i % 6 === seed % 6) as unknown as readonly Indicator[];
    const { updates, hints } = await run(seed, studied, 400);
    // Otherwise the rest of this file says nothing.
    expect(updates).toBeGreaterThan(30);
    expect(hints).toBeGreaterThan(updates / 6);
  },
);
