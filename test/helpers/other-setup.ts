import { Loader } from '../../src/data/loader.ts';
import { SwitchingLoader } from '../../src/data/switching-loader.ts';
import type { Layer } from '../../src/module-types.ts';
import type { LayerOwner, Main } from '../../src/other-rules.ts';
import { AllSymbols } from '../../src/other-symbols/all-symbols.ts';
import { ChartError, type Language } from '../../src/types.ts';
import type { FakeDatafeed } from './fake-datafeed.ts';

/** A module without a chart. A test puts its layers into `layers()`. */
export function owner(name: string) {
  const layers: Layer[] = [];
  return {
    name,
    layers: () => layers,
    has: (layer: Layer) => layers.includes(layer),
    guard: (run) => run(),
  } satisfies LayerOwner;
}

/** All other symbols of a chart without a chart. A test changes `main` and tells them of it, as the chart does. */
export function others(datafeed: FakeDatafeed) {
  const main: { -readonly [Key in keyof Main]: Main[Key] } = {
    symbol: 'AAPL',
    interval: '1m',
    datafeed,
    timeAxis: {},
    lastPrice: { label: true },
  };
  const language: { current: Language } = { current: { locale: 'en-US' } };
  const changed: string[] = [];
  const errors: ChartError[] = [];
  const prices = { fitted: 0, held: false };
  const all = new AllSymbols({
    main: () => main,
    language: () => language.current,
    staleColor: 'gray',
    createLoader: (datafeed, events) =>
      new SwitchingLoader((datafeed, events) => new Loader(datafeed, events), datafeed, events),
    changed: ({ name }) => changed.push(name),
    fitPrices() {
      if (!prices.held) {
        prices.fitted++;
      }
      return !prices.held;
    },
    report: ({ name }, message, error) =>
      errors.push(new ChartError(error?.code ?? 'module-error', message, { cause: error?.cause, module: name })),
  });
  return { all, main, language, changed, errors, prices };
}

/** Every call of these feeds in one list, "SPX: bars latest". */
export function logOf(feeds: Record<string, FakeDatafeed>): string[] {
  const log: string[] = [];
  for (const [name, { calls }] of Object.entries(feeds)) {
    const { push } = calls;
    calls.push = (...added) => {
      log.push(...added.map((call) => `${name}: ${call}`));
      return push.apply(calls, added);
    };
  }
  return log;
}
