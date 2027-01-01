// Checked by `npm run check` and never run: every @ts-expect-error has to be an error, and nothing else may be one.
import { createChart, type Datafeed } from '../../src/index.ts';
import {
  builtIn,
  defineIndicator,
  indicators,
  macd,
  rsi,
  sma,
  type ActiveIndicator,
  type Available,
  type Indicator,
  type IndicatorSource,
  type IndicatorsApi,
  type LaterIndicator,
  type ShownIndicator,
  type InputValuesOf,
} from '../../src/indicators.ts';
import { indicatorSets } from '../../src/indicators/sets.ts';
import { volumeStudies, type ActiveStudy } from '../../src/indicators/volume-studies.ts';

declare const box: HTMLElement;
declare const datafeed: Datafeed;

// --- a definition keeps its id and its inputs, and every plain list takes it
const mine = defineIndicator({
  id: 'my-average',
  name: 'My average',
  inputs: {
    length: { type: 'integer', label: 'Length', default: 20, min: 1, max: 500 },
    factor: { type: 'number', label: 'Factor', default: 2.5 },
    color: { type: 'color', label: 'Color', default: '#e0a030' },
  },
  validate: ({ length, factor }) => (length > factor ? null : 'too short'),
  warmup: ({ length }) => length - 1,
  pane: 'main',
  plots: { value: { type: 'line', color: 'color', width: 'factor' }, sum: { type: 'columns' } },
  calculate(bars, { length, factor, color }) {
    length satisfies number;
    factor satisfies number;
    color satisfies string;
    return { value: bars.map(({ close }) => close), sum: new Float64Array(bars.length) };
  },
});
mine.id satisfies 'my-average';
const none = defineIndicator({
  id: 'none',
  name: 'None',
  inputs: {},
  warmup: () => 0,
  pane: 'own',
  plots: {},
  calculate: () => ({}),
});
const available: Indicator[] = [sma, macd, rsi, mine, none];
const module = indicators({
  available,
  initial: [{ id: 'sma' }, { id: 'sma', inputs: { length: 50, color: '#ff0000' } }],
});
indicators({
  available: [sma, mine],
  onChange: (active) =>
    (active[0]!.key satisfies string, active[0]!.inputs?.length) satisfies number | string | boolean | undefined,
});
createChart(box, { symbol: 'AAPL', interval: '1D', datafeed, modules: [module] });
export const plain: Indicator = mine;

// --- all of ours in one word keep their ids
indicators({ available: [...builtIn, mine], initial: [{ id: 'macd', inputs: { fast: 5 } }, { id: 'my-average' }] });
// @ts-expect-error none of ours has this id
indicators({ available: builtIn, initial: [{ id: 'macdd' }] });

// --- what a customer does not have goes by the same ids
indicators({
  available: [sma, mine],
  denied: { 'my-average': 'Not for your account' },
  onDenied: (id) => id satisfies 'sma' | 'my-average',
});
// @ts-expect-error not in `available`
indicators({ available: [sma, mine], denied: { rsi: 'Not for your account' } });

// --- the API follows from `available`
const chart = createChart(box, {
  symbol: 'AAPL',
  interval: '1D',
  datafeed,
  modules: [indicators({ available: [sma, macd, mine] })],
});
const api = chart.modules.indicators!;
api.add({ id: 'sma' });
api.add({ id: 'sma', inputs: { length: 50 } });
api.add({ id: 'macd', inputs: { fast: 5, signalColor: '#ff0000' } });
api.add({ id: 'my-average', inputs: { factor: 1.5 } });
// @ts-expect-error it may have failed or left the list
chart.modules.indicators.add({ id: 'sma' });
// @ts-expect-error not in `available`
api.add({ id: 'rsi' });
// @ts-expect-error macd has no length
api.add({ id: 'macd', inputs: { length: 3 } });
// @ts-expect-error a length is a number
api.add({ id: 'sma', inputs: { length: '50' } });
// @ts-expect-error a color is a text
api.add({ id: 'sma', inputs: { color: 5 } });

// --- what add returns, and what is in `active`, goes into change and remove
const added = api.add({ id: 'macd' });
added.id satisfies 'macd';
added.inputs.fast satisfies number;
added.inputs.signalColor satisfies string;
api.change(added, { inputs: { fast: 5 } });
// @ts-expect-error macd has no length
api.change(added, { inputs: { length: 5 } });
// @ts-expect-error a length is a number
api.change(api.add({ id: 'sma' }), { inputs: { length: '5' } });
for (const item of api.active) {
  item.id satisfies 'sma' | 'macd' | 'my-average';
  if (item.id === 'my-average') {
    api.change(item, { inputs: { factor: item.inputs.factor * 2 } });
  }
  // @ts-expect-error only one of the three has it
  item.inputs.fast;
  // @ts-expect-error none of them has it
  api.change(item, { inputs: { size: 5 } });
  api.remove(item);
}
api.reset();
if (api.canUndo === 'removed') {
  api.undo();
}
// @ts-expect-error a key is a text
api.change({ ...added, key: 5 }, { inputs: { fast: 5 } });
// @ts-expect-error an id could stand for several of them
api.remove('sma');
// @ts-expect-error read only
api.active = [];
// @ts-expect-error read only
api.add({ id: 'sma' }).inputs.length = 5;
// --- the inputs of one that has none
const { indicators: few } = createChart(box, {
  symbol: 'AAPL',
  interval: '1D',
  datafeed,
  modules: [indicators({ available: [sma, none] })],
}).modules;
few!.add({ id: 'none' });
few!.change(few!.add({ id: 'none', inputs: {} }), { inputs: {} });
// @ts-expect-error it has no length
few!.add({ id: 'none', inputs: { length: 5 } });
// @ts-expect-error inputs are an object
few!.add({ id: 'none', inputs: 5 });
// @ts-expect-error it has no length
few!.change(few!.add({ id: 'none' }), { inputs: { length: 5 } });
declare const either: 'sma' | 'none';
few!.add({ id: either, inputs: { length: 5 } });

// --- Saved and given back.
indicators({ available: [sma, macd, mine], initial: api.active });
// @ts-expect-error macd and mine are not in `available`
indicators({ available: [sma], initial: api.active });
indicators({
  available: [sma, macd],
  initial: [{ id: 'sma' }, { id: 'macd', key: 'own', inputs: { fast: 5 } }, { id: 'sma', inputs: {}, hidden: true }],
});
// @ts-expect-error no such id
indicators({ available: [sma, macd], initial: [{ id: 'smaa' }] });
// @ts-expect-error no such input
indicators({ available: [sma, macd], initial: [{ id: 'sma', inputs: { lenght: 5 } }] });
// @ts-expect-error that is one of macd
indicators({ available: [sma, macd], initial: [{ id: 'sma', inputs: { fast: 5 } }] });
// @ts-expect-error a length is a number
indicators({ available: [sma, macd], initial: [{ id: 'sma', inputs: { length: '5' } }] });
// What was stored somewhere else has any ids.
declare const stored: ActiveIndicator[];
indicators<Available>({ available: [sma], initial: stored });
// @ts-expect-error a list, the chart itself keeps what the trader has changed
indicators({ available: [sma], initial: () => api.active });
// @ts-expect-error the chart does not wait for it
indicators({ available: [sma], initial: async () => api.active });

// --- update takes what the chart was created with, and never `initial`
api.update({ controls: false, legend: false, available: [macd], onChange: (active) => JSON.stringify(active) });
// @ts-expect-error an indicator that `add` knows nothing of
api.update({ available: [rsi] });
// @ts-expect-error it only counts at the start
api.update({ initial: [] });
// @ts-expect-error no such option
api.update({ menus: true });
// @ts-expect-error no such option
indicators({ available: [sma], menus: true });
// @ts-expect-error `active` could have an indicator that its type rules out
chart.update({ modules: [indicators({ available: [sma, macd, mine, rsi], initial: [{ id: 'rsi' }] })] });
chart.update({ modules: [indicators({ available: [sma, macd, mine] })] });
// Who decides later names them.
const all = [sma, macd, rsi];
const later = indicators<(typeof all)[number]>({ available: [sma] });
createChart(box, { symbol: 'AAPL', interval: '1D', datafeed, modules: [later] }).modules.indicators?.add({
  id: 'rsi',
  inputs: { length: 7 },
});

// --- a switch, a choice and a price
const chosen = defineIndicator({
  id: 'chosen',
  name: 'Chosen',
  pane: 'main',
  plots: { value: { type: 'columns' } },
  warmup: () => 0,
  inputs: {
    kind: {
      type: 'choice',
      label: 'Kind',
      options: ['simple', 'fast'],
      default: 'fast',
      labels: { fast: 'Newer bars count more' },
    },
    price: { type: 'source', label: 'Price', default: 'close' },
    wait: { type: 'switch', label: 'Wait', default: true },
  },
  calculate(bars, { kind, price, wait }) {
    kind satisfies 'simple' | 'fast';
    price satisfies 'open' | 'high' | 'low' | 'close' | 'median' | 'typical' | 'mean';
    wait satisfies boolean;
    return { value: bars.map(() => 0) };
  },
});
const three = createChart(box, {
  symbol: 'AAPL',
  interval: '1D',
  datafeed,
  modules: [indicators({ available: [chosen] })],
}).modules.indicators!;
three.add({ id: 'chosen', inputs: { kind: 'simple', price: 'mean', wait: false } });
// @ts-expect-error no option of it
three.add({ id: 'chosen', inputs: { kind: 'fsat' } });
// @ts-expect-error on or off
three.add({ id: 'chosen', inputs: { wait: 1 } });
// @ts-expect-error no price
three.add({ id: 'chosen', inputs: { price: 'volume' } });

// --- a plain list takes any id and any input
const loose = createChart(box, { symbol: 'AAPL', interval: '1D', datafeed, modules: [module] }).modules.indicators!;
loose.add({ id: 'anything', inputs: { length: 5, color: '#ff0000' } }).inputs.length satisfies
  | number
  | string
  | boolean
  | undefined;
loose.change(loose.active[0]!, { inputs: { size: 5 } });
// Each kind of chart fits into a helper that takes any of them.
const count = (each: IndicatorsApi) => each.active.length;
count(api);
count(loose);
// @ts-expect-error no value of an input
loose.add({ id: 'anything', inputs: { length: null } });

// --- the types by name
const calls: IndicatorsApi = loose;
export const items: readonly ShownIndicator[] = calls.active;
export const mineOnly: ShownIndicator<typeof mine>['id'] = 'my-average';

// --- a definition that cannot work
const good = { ...mine, id: 'good' as const };
// @ts-expect-error there is no such input
defineIndicator({ ...good, plots: { value: { type: 'line', color: 'colour' } } });
// @ts-expect-error there is no such input
defineIndicator({ ...good, plots: { value: { type: 'line', color: 'color', width: 'size' } } });
defineIndicator({ ...good, calculate: () => ({ value: [1, null], sum: new Float32Array(2) }) });
defineIndicator({
  ...good,
  plots: { value: { type: 'mark', color: 'color', place: 'above' } },
  calculate: () => ({ value: ['High', null] }),
});
// @ts-expect-error every plot is a list of numbers, or of texts for marks
defineIndicator({ ...good, calculate: () => ({ value: [true] }) });
// @ts-expect-error a number cannot start as a text
defineIndicator({ ...good, inputs: { ...mine.inputs, length: { type: 'integer', label: 'Length', default: '20' } } });
// @ts-expect-error shared by all charts of a page
sma.inputs.length.default = 50;

// --- a study whose values come later
const length = { type: 'integer', label: 'Length', default: 20 } as const;
const flow: LaterIndicator<'flow', { length: typeof length }> = {
  id: 'flow',
  name: 'Order flow',
  inputs: { length },
  pane: 'own',
  plots: { value: { type: 'columns' } },
  runs: 'price',
  lag: 500,
  run: async ({ bars, inputs, symbol, interval, complete, known }, signal) => {
    [inputs.length, symbol.id, interval, complete, known, signal.aborted] satisfies (
      | string
      | number
      | boolean
      | undefined
    )[];
    return { type: 'values', values: { value: bars.map(({ volume }) => volume ?? null) }, warmup: 0 };
  },
};
export const anyStudy: LaterIndicator = flow;
const studies = createChart(box, {
  symbol: 'AAPL',
  interval: '1D',
  datafeed,
  modules: [indicators({ available: [sma, flow] })],
}).modules.indicators!;
studies.add({ id: 'flow', inputs: { length: 5 } }).inputs.length satisfies number;
studies.add({ id: 'sma' });
// @ts-expect-error not in `available`
studies.add({ id: 'flwo' });
// @ts-expect-error a length is a number
studies.add({ id: 'flow', inputs: { length: '5' } });
export const inputsOfFlow: InputValuesOf<(typeof flow)['inputs']> = { length: 3 };
// @ts-expect-error a length is a number
export const wrongInputs: InputValuesOf<(typeof flow)['inputs']> = { length: '3' };
// @ts-expect-error nobody would know which values are right
export const withoutWarmup: LaterIndicator = { ...flow, run: async () => ({ type: 'values', values: { value: [1] } }) };

// --- the same through defineIndicator, which knows its inputs and its plots
const served = defineIndicator({
  id: 'served',
  name: 'Served',
  pane: 'own',
  inputs: {
    fast: { type: 'integer', label: 'Fast', default: 5 },
    slow: { type: 'integer', label: 'Slow', default: 9 },
    color: { type: 'color', label: 'Color', default: '#3b82f6' },
  },
  validate: ({ fast, slow }) => (fast < slow ? null : 'The fast one has to be below the slow one'),
  read: (saved) => ({ ...saved, fast: saved.quick ?? saved.fast }),
  plots: { value: { type: 'line', color: 'color' } },
  async run({ bars, inputs }, signal) {
    inputs.fast satisfies number;
    signal satisfies AbortSignal;
    // @ts-expect-error a color changes no number, so a run does not get it
    inputs.color;
    return { type: 'values', values: { value: bars.map(({ close }) => close * inputs.slow) }, warmup: 0 };
  },
});
served.id satisfies 'served';
export const servedStudy: LaterIndicator = served;
// @ts-expect-error there is no such input
defineIndicator({ ...served, plots: { value: { type: 'line', color: 'colour' } } });
// @ts-expect-error a warmup is missing
defineIndicator({ ...served, run: async () => ({ type: 'values', values: { value: [1] } }) });
const onServer = createChart(box, {
  symbol: 'AAPL',
  interval: '1D',
  datafeed,
  modules: [indicators({ available: [sma, served] })],
}).modules.indicators!;
onServer.add({ id: 'served', inputs: { slow: 7 } }).inputs.fast satisfies number;
// @ts-expect-error not in `available`
onServer.add({ id: 'srved' });

// --- a list that arrives later counts as one indicator with any inputs, whose id has its prefix
declare const ours: IndicatorSource<`ours:${string}`>;
const withOurs = createChart(box, {
  symbol: 'AAPL',
  interval: '1D',
  datafeed,
  modules: [indicators({ available: [sma, ours] })],
});
const mixed = withOurs.modules.indicators!;
mixed.add({ id: 'sma', inputs: { length: 5 } }).inputs.length satisfies number;
mixed.change(mixed.add({ id: 'ours:4f1c', inputs: { length: 7 } }), { inputs: { size: 5 } });
// @ts-expect-error neither one of ours nor one of the list
mixed.add({ id: 'smaa' });
// @ts-expect-error a length is a number
mixed.add({ id: 'sma', inputs: { length: '5' } });
mixed.update({ available: [ours] });
// @ts-expect-error an indicator that `add` knows nothing of
mixed.update({ available: [rsi] });
withOurs.update({ modules: [indicators({ available: [sma, ours] })] });
count(mixed);
export const kinds: readonly Available[] = [sma, flow, ours];

// --- sets are checked against `available`, and `sets` is in the API only with them
const withSets = createChart(box, {
  symbol: 'AAPL',
  interval: '1D',
  datafeed,
  modules: [
    indicators({
      available: [sma, macd],
      sets: indicatorSets({
        storage: null,
        available: [
          {
            id: 'a',
            name: 'A',
            active: [
              { id: 'sma', inputs: { length: 5 } },
              { id: 'macd', hidden: true },
            ],
          },
        ],
      }),
    }),
  ],
}).modules.indicators!;
const review = withSets.sets.use(withSets.sets.now.available[0]!);
review?.reasons satisfies readonly string[] | undefined;
withSets.sets.update({ available: [{ id: 'b', name: 'B', active: [{ id: 'macd', inputs: { fast: 5 } }] }] });
// @ts-expect-error no such id
withSets.sets.update({ available: [{ id: 'b', name: 'B', active: [{ id: 'rsi' }] }] });
// @ts-expect-error there are none
api.sets;
// A list from elsewhere has any ids, also with sets.
const fromElsewhere = createChart(box, {
  symbol: 'AAPL',
  interval: '1D',
  datafeed,
  modules: [
    indicators<Available>({
      available: [sma],
      initial: stored,
      sets: indicatorSets({ storage: null, available: [{ id: 'a', name: 'A', active: [{ id: 'sma' }] }] }),
    }),
  ],
}).modules.indicators!;
fromElsewhere.sets.now.canSave satisfies boolean;
indicators({
  available: [sma],
  // @ts-expect-error not in `available`
  sets: indicatorSets({ storage: null, available: [{ id: 'a', name: 'A', active: [{ id: 'rsi' }] }] }),
});
indicators({
  available: [sma],
  // @ts-expect-error a length is a number
  sets: indicatorSets({
    storage: null,
    available: [{ id: 'a', name: 'A', active: [{ id: 'sma', inputs: { length: '5' } }] }],
  }),
});
indicators({
  available: [sma],
  // @ts-expect-error it has no such input
  sets: indicatorSets({
    storage: null,
    available: [{ id: 'a', name: 'A', active: [{ id: 'sma', inputs: { lenght: 5 } }] }],
  }),
});
indicators({
  available: [sma],
  // @ts-expect-error a key is made for each use
  sets: indicatorSets({ storage: null, available: [{ id: 'a', name: 'A', active: [{ id: 'sma', key: 'x' }] }] }),
});

// --- volume by price
const byPrice = createChart(box, {
  symbol: 'A',
  interval: '1m',
  datafeed,
  modules: [volumeStudies({ available: ['visible'], defaults: { side: 'left', rows: undefined } })],
});
const profile = byPrice.modules.volumeStudies?.add({ id: 'visible', inputs: { rows: 20 } });
profile satisfies ActiveStudy | undefined;
const values = profile && byPrice.modules.volumeStudies?.valuesOf(profile);
if (values?.id === 'visible') {
  values.profiles[0]?.point?.volume satisfies number | undefined;
}
if (values?.id === 'anchoredVwap') {
  values.value satisfies number | null;
}
volumeStudies({ initial: [{ id: 'anchoredVwap', from: 1, inputs: { lineWidth: 1 } }] });
volumeStudies({ initial: [{ id: 'fixed', from: 1, to: 2, inputs: { rows: 5 } }] });
// @ts-expect-error it ends somewhere
volumeStudies({ initial: [{ id: 'fixed', from: 1 }] });
// @ts-expect-error it begins somewhere
volumeStudies({ initial: [{ id: 'anchoredVwap' }] });
// @ts-expect-error there is no such study
volumeStudies({ initial: [{ id: 'visibel' }] });
// @ts-expect-error a side is left or right
volumeStudies({ defaults: { side: 'up' } });
// @ts-expect-error no profile has a length
byPrice.modules.volumeStudies?.add({ id: 'visible', inputs: { length: 5 } });
const byVolume = byPrice.modules.volumeStudies!;
const [someStudy] = byVolume.active;
if (someStudy) {
  byVolume.change(someStudy, { hidden: true, from: 5 });
}
byVolume.change(byVolume.add({ id: 'fixed', from: 1, to: 2 }), { to: 3, inputs: { rows: 5 } });
const line = byVolume.add({ id: 'anchoredVwap', from: 1 });
byVolume.change(line, { from: 2, inputs: { lineWidth: 2 } });
// @ts-expect-error a line goes on until now
byVolume.change(line, { to: 3 });
// @ts-expect-error it has no rows
byVolume.change(line, { inputs: { rows: 5 } });
// @ts-expect-error nobody picks the bars of this one
byVolume.change(byVolume.add({ id: 'visible' }), { from: 3 });
volumeStudies({
  // @ts-expect-error nobody could know which of the two counts
  source: { getVolume: () => [{ time: 1, prices: [{ price: 1, volume: 1 }], bars: [{ low: 1, high: 1, volume: 1 }] }] },
});
