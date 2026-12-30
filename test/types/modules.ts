// Checked by `npm run check` and never run: every @ts-expect-error has to be an error, and nothing else may be one.
import { language } from '../../src/i18n.ts';
import { legendRows } from '../../src/legend-rows.ts';
import {
  createChart,
  type Chart,
  type ChartModule,
  type ChartOptions,
  type ChartType,
  type Datafeed,
  type Layer,
  type Logarithm,
  type ModuleChart,
  type ModuleApis,
  type ModuleEntry,
  type Owner,
  type ReadyApis,
  type PriceLabels,
  type ScaleName,
  type ScaleSetting,
  type Theme,
} from '../../src/index.ts';
import { quote } from '../../src/quote.ts';
import { percent } from '../../src/scales.ts';
import { symbolSearch, type SymbolSearch } from '../../src/symbol-search.ts';
import { dark, theme as look } from '../../src/theme.ts';
import { searchFromTradingViewDatafeed, type ForeignDatafeed } from '../../src/tradingview.ts';

declare const box: HTMLElement;
declare const datafeed: Datafeed;
declare const pro: boolean;
declare const other: AbortSignal;
const base = { symbol: 'AAPL', interval: '1D', datafeed } as const;

interface VolumeApi {
  update(options: { height?: number }): void;
}
interface PickerApi<Id> {
  readonly active: readonly Id[];
  add(id: Id): void;
}
declare function theme(color: string): ChartModule<'theme'>;
declare function volume(): ChartModule<'volume', VolumeApi>;
declare function picker<const Id extends string>(available: readonly Id[]): ChartModule<'picker', PickerApi<Id>>;

/** Files that are loaded with import(). */
declare const files: { picker(): Promise<{ picker: typeof picker }>; orders(): Promise<{ Orders: typeof Orders }> };

/** Compiles only if these are exactly the keys. */
declare function keysOf<Apis>(apis: Apis, keys: { [Key in keyof Apis]: true } & Record<string, true>): void;

// --- an enabled module is a key, one that is not enabled is an error, a module without an API is no key
const chart = createChart(box, { ...base, modules: [theme('red'), volume(), picker(['sma', 'macd'])] });
keysOf(chart.modules, { volume: true, picker: true });
chart.modules.volume?.update({ height: 0.3 });
chart.modules.picker?.add('sma');
// @ts-expect-error the API decides what it takes
chart.modules.picker?.add('rsi');
// @ts-expect-error it may be loading, have failed or have left
chart.modules.volume.update({});
// @ts-expect-error a theme has no API
chart.modules.theme;
// @ts-expect-error not in the list
chart.modules.symbolSearch;
// @ts-expect-error only modules put something in here
chart.modules.volume = undefined;

// --- ready gives the same without undefined
const ready = await chart.ready();
keysOf(ready, { volume: true, picker: true });
ready.volume.update({ height: 0.3 });
ready.picker.active satisfies readonly ('sma' | 'macd')[];
// @ts-expect-error a theme has no API
ready.theme;

// --- a lazy entry
const lazy = createChart(box, { ...base, modules: [volume(), () => Promise.resolve(picker(['sma']))] });
keysOf(lazy.modules, { volume: true, picker: true });
lazy.modules.picker?.add('sma');
// @ts-expect-error macd is not available in this one
lazy.modules.picker?.add('macd');

// --- several lazy entries, written as for import()
const lazies = createChart(box, {
  ...base,
  modules: [
    () => files.picker().then((m) => m.picker(['sma'])),
    () => files.orders().then((m) => new m.Orders()),
    () => Promise.resolve(volume()),
  ],
});
keysOf(lazies.modules, { picker: true, orders: true, volume: true });
lazies.modules.picker?.add('sma');
lazies.modules.orders?.place(1);
// @ts-expect-error not available
lazies.modules.picker?.add('macd');
// @ts-expect-error a kind that the chart was not created with
lazies.update({ modules: [() => Promise.resolve(alerts)] });
const twoLazies = createChart(box, {
  ...base,
  modules: [() => files.picker().then((m) => m.picker(['sma'])), () => files.orders().then((m) => new m.Orders())],
});
keysOf(twoLazies.modules, { picker: true, orders: true });

// --- a lazy entry with a title, which the chart shows while it loads
const titled = createChart(box, {
  ...base,
  modules: [{ title: 'Orders', load: () => files.picker().then((m) => m.picker(['sma'])) }, volume()],
});
keysOf(titled.modules, { picker: true, volume: true });
titled.modules.picker?.add('sma');
(await titled.ready()).picker.active satisfies readonly 'sma'[];
titled.update({ modules: [{ title: 'Orders', load: () => files.picker().then((m) => m.picker(['sma'])) }] });
// @ts-expect-error not available
titled.modules.picker?.add('macd');
// @ts-expect-error a kind that the chart was not created with
titled.update({ modules: [{ title: 'Orders', load: () => files.orders().then((m) => new m.Orders()) }] });
// Next to one, a module that is written in the list still knows its parameters.
const besideTitled = createChart(box, {
  ...base,
  modules: [
    { title: 'Orders', load: () => files.orders().then((m) => new m.Orders()) },
    { title: 'Studies', load: () => files.picker().then((m) => m.picker(['sma'])) },
    {
      name: 'logo',
      attach(chart) {
        chart.redraw();
      },
    },
    { name: 'ctx', attach: ({ redraw }) => ({ api: { go: (_times: number) => redraw() } }) },
    () => files.picker().then((m) => m.picker(['macd'])),
  ],
});
keysOf(besideTitled.modules, { orders: true, picker: true, ctx: true });
besideTitled.modules.orders?.place(1);
// A module that has a `load` of its own is a module.
const loading = {
  name: 'loading',
  attach: () => ({ api: { go() {} } }),
  load: () => Promise.resolve(volume()),
} as const;
keysOf(createChart(box, { ...base, modules: [loading] }).modules, { loading: true });
// @ts-expect-error without a title
createChart(box, { ...base, modules: [{ load: () => Promise.resolve(volume()) }] });
// @ts-expect-error no promise
createChart(box, { ...base, modules: [{ title: 'Volume', load: () => volume() }] });

// --- modules in plain JavaScript: loaded lazily they give no key and take none away
declare const untyped: () => Promise<any>;
const mixed = createChart(box, { ...base, modules: [volume(), untyped] });
mixed.modules.volume?.update({});
// @ts-expect-error nothing is known about it
mixed.modules.other;
// Listed directly nothing is known about the whole list any more, but it can be used.
declare const js: any;
const unknown = createChart(box, { ...base, modules: [volume(), js] });
unknown.modules.volume?.update({});
(await unknown.ready()).volume.update({});
unknown.update({ modules: [js] });

// --- a list with a condition
const some = createChart(box, { ...base, modules: [theme('red'), ...(pro ? [volume()] : [])] });
keysOf(some.modules, { volume: true });
const either = createChart(box, { ...base, modules: [pro ? picker(['sma', 'macd']) : picker(['sma'])] });
keysOf(either.modules, { picker: true });
either.modules.picker?.add('sma');

// --- a list typed as ModuleEntry[] takes everything and knows nothing
const list: ModuleEntry[] = [theme('red'), volume()];
const loose = createChart(box, { ...base, modules: list });
keysOf(loose.modules, {});
loose.update({ modules: [picker(['sma'])] });

// --- no list: nothing is promised, so it can get any module later
const bare = createChart(box, base);
keysOf(bare.modules, {});
bare.update({ symbol: 'MSFT' });
// @ts-expect-error not enabled
bare.modules.volume;
bare.update({ modules: [volume()] });
bare.update({ modules: [() => files.orders().then((m) => new m.Orders()), volume()] });
// @ts-expect-error neither a module nor a function
bare.update({ modules: [5] });
// Such a chart takes any function. One that loads no module is a `module-failed` for `onError`.
bare.update({ modules: [() => 5] });
// @ts-expect-error with a list it is seen here
chart.update({ modules: [() => 5] });

// --- a broker's own module with and without an API, written as an object and as a class
const plain: ChartModule = { name: 'logo', attach() {} };
const cleaning: ChartModule<'timer'> = { name: 'timer', attach: () => () => {} };
const alerts: ChartModule<'alerts', { count(): number }> = {
  name: 'alerts',
  attach: ({ redraw }) => ({ api: { count: () => 3 }, cleanup: redraw }),
};
const inferred = { name: 'notes', attach: () => ({ api: { add(_text: string) {} } }) } as const;
class Orders {
  readonly name = 'orders';
  attach() {
    return { api: { place: (_price: number) => {} } };
  }
}
class Clock implements ChartModule<'clock'> {
  readonly name = 'clock';
  attach() {}
}
const own = createChart(box, { ...base, modules: [plain, cleaning, alerts, inferred, new Orders(), new Clock()] });
keysOf(own.modules, { alerts: true, notes: true, orders: true });
own.modules.alerts?.count().toFixed();
own.modules.notes?.add('note');
own.modules.orders?.place(1);
// @ts-expect-error a price is a number
own.modules.orders?.place('1');
// @ts-expect-error the API does not fit
export const wrongApi: ChartModule<'alerts', { count(): number }> = { name: 'alerts', attach: () => ({ api: {} }) };
// @ts-expect-error its type promises an API, and nobody would get one
export const noApi: ChartModule<'alerts', { count(): number }> = { name: 'alerts', attach() {} };
// @ts-expect-error only a cleanup is none
export const onlyCleanup: ChartModule<'alerts', { count(): number }> = { name: 'alerts', attach: () => () => {} };
// @ts-expect-error the name does not fit
export const wrongName: ChartModule<'alerts'> = { name: 'alert', attach() {} };
// @ts-expect-error a module with an API has to say so in its type, or nobody could call it
export const hidden: ChartModule = { name: 'alerts', attach: () => ({ api: { count: () => 3 } }) };
// The ones without a name in their type hide nothing, also in a list that is made first.
const made = [plain, volume()];
keysOf(createChart(box, { ...base, modules: made }).modules, { volume: true });

// --- a module written in the list knows its parameters, with and without an API
const inline = createChart(box, {
  ...base,
  modules: [
    {
      name: 'logo',
      attach(chart) {
        chart.redraw();
      },
    },
    { name: 'ctx', attach: ({ redraw }) => ({ api: { go: (_times: number) => redraw() } }) },
    async () => ({ name: 'late' as const, attach: (chart: ModuleChart) => ({ api: { go: chart.redraw } }) }),
    () => files.picker().then((m) => m.picker(['sma'])),
    () => files.orders().then((m) => new m.Orders()),
    volume(),
  ],
});
keysOf(inline.modules, { ctx: true, late: true, picker: true, orders: true, volume: true });
inline.modules.ctx?.go(2);
// @ts-expect-error a number of times
inline.modules.ctx?.go('2');
createChart(box, {
  ...base,
  modules: [
    async () => ({
      name: 'late',
      // @ts-expect-error in a module that a function in the list returns, the parameter needs its type, as in `late`
      attach(chart) {
        chart.redraw();
      },
    }),
  ],
});
createChart(box, {
  ...base,
  modules: [
    {
      name: 'logo',
      attach(chart) {
        chart.redraw();
      },
    },
    // @ts-expect-error the list is checked, also next to a module that is written in it
    () => 5,
  ],
});

const legacy: ChartModule<'legacy', any> = { name: 'legacy', attach: () => ({ api: 5 }) };
const old = createChart(box, { ...base, modules: [legacy, volume()] });
keysOf(old.modules, { legacy: true, volume: true });
old.modules.legacy?.whatever();

// A name that is any string cannot be a key: every typo would be one too.
const unnamed = { name: 'unnamed', attach: () => ({ api: { run() {} } }) };
const nameless = createChart(box, { ...base, modules: [unnamed, volume()] });
keysOf(nameless.modules, { volume: true });
// @ts-expect-error
nameless.modules.typo;

// --- update takes the kinds from the start and refuses others; createChart<...> names more
chart.update({ symbol: 'MSFT' });
chart.update({ modules: [theme('blue')] });
chart.update({ modules: [] });
chart.update({ modules: undefined });
lazy.update({ modules: [() => Promise.resolve(picker(['sma']))] });
// @ts-expect-error a kind that the chart was not created with
some.update({ modules: [picker(['sma'])] });
const all = [theme('red'), volume(), picker(['sma'])];
const later = createChart<(typeof all)[number]>(box, { ...base, modules: [theme('red')] });
later.update({ modules: all });
later.modules.picker?.add('sma');

// --- a function for any chart, a variable for one chart, and the types by name
export function show(any: Chart): void {
  any.update({ symbol: 'MSFT' });
  any.state.message satisfies string | null;
}
show(chart);
show(bare);
show(loose);
// A wrapper that hands on all options: a plain chart may have no modules that can be changed.
export function handOn(plain: Chart, any: Chart<ModuleEntry>, changes: Partial<ChartOptions>): void {
  any.update(changes);
  // @ts-expect-error `modules`
  plain.update(changes);
}
declare const options: ChartOptions;
handOn(chart, createChart(box, options), options);
type Volume = ChartModule<'volume', VolumeApi>;
type Picker = ChartModule<'picker', PickerApi<'sma'>>;
export let current: Chart<Volume> | undefined;
current = createChart(box, { ...base, modules: [volume()] });
declare const both: Chart<Volume | Picker>;
declare const none: Chart;
current = both;
export const least: Chart = both;
// Whoever gets one of these would wait for an API that is not there.
// @ts-expect-error it may have no modules at all
current = none;
// @ts-expect-error
current = bare;
// @ts-expect-error nobody knows its modules
current = loose;
// @ts-expect-error it may have only one of them
export const more: Chart<Volume | Picker> = current;

// --- the type comes from the list, wherever the chart goes
const logo = { name: 'logo', attach() {} } as const;
export let any: Chart;
any = createChart(box, {
  ...base,
  modules: [
    {
      name: 'logo',
      attach(chart) {
        chart.redraw();
      },
    },
  ],
});
any = createChart(box, { ...base, modules: [() => files.orders().then((m) => new m.Orders()), logo] });
any = createChart(box, base);
export class Field {
  chart: Chart = createChart(box, {
    ...base,
    modules: [
      {
        name: 'logo',
        attach(chart) {
          chart.redraw();
        },
      },
      volume(),
    ],
  });
}
export function make(): Chart {
  return createChart(box, {
    ...base,
    modules: [{ name: 'ctx', attach: ({ redraw }) => ({ api: { go: () => redraw() } }) }],
  });
}
declare const holder: { current: Chart | null };
holder.current = createChart(box, {
  ...base,
  modules: [
    {
      name: 'logo',
      attach(chart) {
        chart.redraw();
      },
    },
  ],
});
holder.current = createChart(box, base);
export const annotated: Chart<Volume> = createChart(box, {
  ...base,
  modules: [
    volume(),
    {
      name: 'logo',
      attach(chart) {
        chart.redraw();
      },
    },
  ],
});
// @ts-expect-error it has no volume
export const lie: Chart<Volume> = createChart(box, base);
export const named: Chart<Volume> = createChart<Volume>(box, base);

export type Names = keyof ModuleApis<typeof alerts | (() => Promise<typeof inferred>)> & keyof ReadyApis<typeof alerts>;
'alerts' satisfies Names;

// --- the theme and the language are modules without an API, and no options
const styled = createChart(box, { ...base, modules: [look(dark), language({ locale: 'pl' }), volume()] });
keysOf(styled.modules, { volume: true });
styled.update({ modules: [look({ ...dark, up: '#dc8518' })] });
// @ts-expect-error list theme(dark)
styled.update({ theme: 'dark' });
// @ts-expect-error list language({ locale: 'pl' })
createChart(box, { ...base, locale: 'pl' });

// --- the look of the controls, all of it optional
look({ ...dark, controls: {} });
look({ ...dark, controls: undefined });
look({ ...dark, controls: { popover: '#0a0a0a', border: undefined, ring: 'oklch(0.7 0.1 250)', radius: 10 } });
// @ts-expect-error a number of pixels
look({ ...dark, controls: { radius: '10px' } });
// @ts-expect-error a typo
look({ ...dark, controls: { popver: '#0a0a0a' } });
chart.state.theme.controls satisfies Theme['controls'];

// --- what a module can do with elements, the focus and the buttons in its legend row
export const level: ChartModule = {
  name: 'level',
  attach({ main, addElement, focus }) {
    const remove = addElement('top', box);
    remove satisfies () => void;
    addElement('side', box) satisfies () => void;
    // @ts-expect-error what is in the middle is the chart
    addElement('middle', box);
    focus() satisfies void;
    // @ts-expect-error there is no other place
    addElement('bottom', box);
    main.addElement(box, ({ y, legendHeight }, crosshair) => ({
      x: 8,
      y: Math.max(legendHeight, crosshair?.y ?? y(100)),
    })) satisfies () => void;
    main.addElement(box, () => null);
    // @ts-expect-error a place has two sides
    main.addElement(box, () => ({ x: 8 }));
    main.addLayer({
      draw() {},
      legend: legendRows(() => ({
        key: 'level',
        label: 'Level 100',
        values: [],
        actions: [{ icon: 'settings', label: 'Change', run: (button) => button.focus() }],
      })),
    });
    main.addLayer({
      draw(_painter, frame) {
        frame.wickWidth satisfies number;
        // @ts-expect-error a frame only tells
        frame.wickWidth = 1;
      },
    });
    // As before: without a key, and with a `run` that needs no button.
    main.addLayer({
      draw() {},
      legend: legendRows(() => ({
        label: 'Level',
        values: [],
        actions: [{ icon: 'remove', label: 'Remove', run: remove }],
      })),
    });
    // @ts-expect-error the chart itself draws no rows
    main.addLayer({ draw() {}, legend: () => ({ label: 'Level', values: [] }) });
    // @ts-expect-error a key is a text
    main.addLayer({ draw() {}, legend: legendRows(() => ({ key: 5, label: 'Level', values: [] })) });
    main.addLayer({ order: 'front', draw: (painter) => painter.axisLabel(100, '100.00', '#fff') });
    // @ts-expect-error the text of a label is the module's, a number has no decimals
    main.addLayer({ draw: (painter) => painter.axisLabel(1, 2, '#fff') });
    // @ts-expect-error there is no such order
    main.addLayer({ order: 'top', draw() {} });
    main.addLayer({
      draw() {},
      legend: legendRows(() => ({
        label: '',
        values: [],
        // @ts-expect-error run gets an element, and no event
        actions: [{ icon: 'remove', label: '', run: (event: MouseEvent) => event.clientX }],
      })),
    });
    main.addLayer({
      draw(painter) {
        painter.fill(new Float64Array(4), [0, 0, 1, 1], '#fff', 0.5, { full: 0, none: 10 });
        painter.fill([], [], '#fff');
        // @ts-expect-error a fade has two ends
        painter.fill([], [], '#fff', 1, { full: 0 });
      },
    });
  },
};

// --- something in the place of the candles
export const dots: ChartModule = {
  name: 'dots',
  attach({ setType, watch }) {
    const layer: Layer = { draw() {} };
    setType({ id: 'dots', name: 'Dots', layer });
    setType({ id: 'dots', name: 'Dots', derived: true, layer } satisfies ChartType);
    setType(null);
    // @ts-expect-error a type draws
    setType({ id: 'dots', name: 'Dots' });
    // @ts-expect-error null takes it back
    setType();
    watch(({ chartType }) => chartType satisfies string);
  },
};
chart.state.chartType satisfies string;
// @ts-expect-error a module sets it
chart.state.chartType = 'dots';

// --- the price scale
export const scales: ChartModule = {
  name: 'scales',
  attach({ setScale, watch }) {
    const logarithm: Logarithm = {
      to: Math.log,
      from: Math.exp,
      ticks: ({ min, max }, height, step, spacing, offset) => [min + offset, max, height, step, spacing],
    };
    setScale({ logarithm } satisfies ScaleSetting);
    setScale({ logarithm: undefined });
    setScale({});
    setScale(null);
    // @ts-expect-error it has three functions
    setScale({ logarithm: {} });
    setScale({ labels: percent });
    setScale({ logarithm, labels: undefined });
    setScale({ labels: percent, since: '2026-03-12' });
    // @ts-expect-error a day as a text
    setScale({ since: Date.UTC(2026, 2, 12) });
    // @ts-expect-error it comes from @candlespan/chart-types/scales
    setScale({ labels: 'percent' });
    // @ts-expect-error null takes it back
    setScale();
    watch(({ scale, priceLabels }) => (scale satisfies ScaleName, priceLabels satisfies PriceLabels));
  },
};
chart.state.scale satisfies 'linear' | 'logarithmic';
chart.state.priceLabels satisfies 'price' | 'percent' | 'index';
// @ts-expect-error a module sets it
chart.state.scale = 'linear';

// --- what a module says, and what it begins for a symbol
export const alarm: ChartModule = {
  name: 'alarm',
  title: 'Alarm',
  attach(chart) {
    chart.notice('Alarm: not live');
    chart.notice(null);
    // @ts-expect-error a text
    chart.notice(5);
    void fetch('/alarms', { signal: chart.scope().signal });
    chart.scope() satisfies Owner;
    // @ts-expect-error all modules have the same one
    chart.scope().signal = other;
  },
};

// --- the symbol search
declare const search: SymbolSearch;
declare const foreign: ForeignDatafeed;
declare const searchable: Required<ForeignDatafeed>;
const searching = createChart(box, {
  ...base,
  modules: [symbolSearch({ search: async (text, _signal) => [{ symbol: text }] })],
});
keysOf(searching.modules, { symbolSearch: true });
searching.modules.symbolSearch?.open();
searching.modules.symbolSearch?.update({ search: searchFromTradingViewDatafeed(searchable), limit: 20 });
// @ts-expect-error it may have no `searchSymbols`
searchFromTradingViewDatafeed(foreign);
// @ts-expect-error unknown
searching.modules.symbolSearch?.update({ limits: 20 });
// @ts-expect-error a match needs a symbol
symbolSearch({ search: async () => [{ name: 'Apple' }] });
// @ts-expect-error there is nothing to search with
symbolSearch({ delay: 100 });
symbolSearch({ search, delay: 100, placeholder: 'ISIN or name' });

quote();
quote({
  since: async ({ id }, signal) => ({ price: id.length, day: '2026-12-23', until: signal.aborted ? undefined : 0 }),
});
quote({ since: async () => null });
// @ts-expect-error: a day is needed, or nobody knows what the change is since
quote({ since: async () => ({ price: 1 }) });

// --- a layer may be told from which bar on something has changed, and has to do without it
const suffix: Layer = {
  update({ bars, changedFrom }) {
    bars.slice(changedFrom ?? 0);
    // @ts-expect-error it can be missing
    bars[changedFrom];
  },
  draw() {},
};
suffix.update?.({
  bars: [],
  symbol: { id: 'A', name: 'A', tickSize: 1, timezone: 'UTC', intervals: [] },
  complete: true,
  interval: '1D',
  waited: 0,
});
