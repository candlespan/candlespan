import { afterEach, expect, test, vi } from 'vitest';
import { chartType, type ChartTypeApi } from '../../../src/chart-types/attach.ts';
import { bars } from '../../../src/chart-types/bars.ts';
import { baseline } from '../../../src/chart-types/baseline.ts';
import { candles } from '../../../src/chart-types/candles.ts';
import { defineChartType, type TypeSettings } from '../../../src/chart-types/define.ts';
import { line } from '../../../src/chart-types/line.ts';
import type { ChartTypeOptions, TypeChoice } from '../../../src/chart-types/options.ts';
import { pl } from '../../../src/i18n/pl.ts';
import type { Layer } from '../../../src/module-types.ts';
import { bar } from '../../helpers/bars.ts';
import { FakeChart, fakeModule } from '../../helpers/fake-module.ts';
import { TypeChart } from '../../helpers/type-chart.ts';

const log = vi.spyOn(console, 'error');
afterEach(() => expect(log).not.toHaveBeenCalled());

const available = [candles, bars, line];
const list = [bar(0, 10), bar(1, 20)];

/** Without the menu, because it needs a DOM. */
function mount(options: Partial<ChartTypeOptions> = {}) {
  const onChange = vi.fn<(choice: TypeChoice) => void>();
  const chart = new TypeChart(chartType({ available, controls: false, onChange, ...options }));
  const api = chart.fake.host.apis.chartType as ChartTypeApi;
  return { chart, host: chart.fake.host, api, onChange, told: () => onChange.mock.calls.flat() };
}

const boom = new Error('boom');
const fail = (): never => {
  throw boom;
};
const ERROR = 'Module "chartType": Chart type "acme/dots" failed: boom';

/** A type of a broker. `make` counts how often its layer was made. */
function dots(own: Partial<Layer> = {}) {
  const make = vi.fn<(settings: TypeSettings) => Layer>(() => ({ draw() {}, ...own }));
  return { make, type: defineChartType({ id: 'acme/dots', name: 'Dots', layer: make }) };
}

test('what are no options throws', () => {
  for (const options of [undefined, null, 'line']) {
    expect(() => chartType(options as never)).toThrow(new TypeError('chartType: options must be an object'));
  }
  expect(() => chartType({} as never)).toThrow('chartType: "available" must be a list of chart types');
});

test('the options can be an instance, with onChange as a method of its class', () => {
  const saved: TypeChoice[] = [];
  class Options {
    available = available;
    controls = false;
    get initial() {
      return 'line' as const;
    }
    onChange(choice: TypeChoice) {
      saved.push(choice);
    }
  }
  const chart = new TypeChart(chartType(new Options()));
  expect(chart.shown).toBe('line');
  (chart.fake.host.apis.chartType as ChartTypeApi).use('bars');
  expect(saved).toEqual([{ id: 'bars' }]);
});

test('has a title for what the chart says about it', () => {
  expect(chartType({ available }).title).toBe('Chart type');
});

test('starts with the first type, and tells nobody', () => {
  const { chart, api, told } = mount();
  expect([chart.shown, api.now, told(), chart.errors]).toEqual(['candles', { id: 'candles' }, [], []]);
  const saved = mount({ initial: { id: 'line' } });
  expect([saved.chart.shown, saved.api.now, saved.told()]).toEqual(['line', { id: 'line' }, []]);
  const gone = mount({ initial: 'acme/dots' });
  expect([gone.chart.shown, gone.told()]).toEqual(['candles', []]);
  expect(gone.chart.errors).toEqual([expect.stringContaining('"acme/dots" is not available')]);
});

test('its candles are those of the chart, which mixes a translucent color with the background: a type could not', () => {
  const { panes } = new FakeChart().host;
  const { host, api } = mount();
  expect(host.panes).toEqual(panes);
  api.use('bars');
  expect(host.panes).not.toEqual(panes);
  api.use('candles');
  expect(host.panes).toEqual(panes);
});

test('use shows another type at once, and tells it once', () => {
  const { chart, host, api, told } = mount();
  api.use('line');
  expect([chart.shown, api.now, told()]).toEqual(['line', { id: 'line' }, [{ id: 'line' }]]);
  expect(host.type).toMatchObject({ id: 'line', name: 'Line', derived: false });
  api.use('line');
  expect(told()).toHaveLength(1);
  api.use('candles');
  expect([chart.shown, told()]).toEqual(['candles', [{ id: 'line' }, { id: 'candles' }]]);
});

test('derived reaches the chart', () => {
  const { host } = mount({
    available: [{ id: 'acme/mean', name: 'Mean', derived: true, layer: () => ({ draw() {} }) }],
  });
  expect(host.type!.derived).toBe(true);
});

test('use takes what now and onChange give', () => {
  const { chart, api, told } = mount();
  api.use({ id: 'bars' });
  expect(chart.shown).toBe('bars');
  const { now: chosen } = api;
  api.use('line');
  api.use(chosen);
  api.use(told()[1]!);
  expect(told()).toEqual([{ id: 'bars' }, { id: 'line' }, { id: 'bars' }, { id: 'line' }]);
});

test('use of what is not available throws, and nothing changes', () => {
  const { chart, api, told } = mount({ initial: 'line' });
  const message = 'chartType: "renko" is not available. Available: candles, bars, line';
  for (const type of ['renko', { id: 'renko' }]) {
    expect(() => api.use(type)).toThrow(new RangeError(message));
  }
  expect([chart.shown, api.now, told()]).toEqual(['line', { id: 'line' }, []]);
});

test('a list without the type that is shown: the first one stands in for it', () => {
  const { chart, api, told } = mount({ initial: 'line' });
  api.update({ available: [bars, candles] });
  expect([chart.shown, api.now, told()]).toEqual(['bars', { id: 'bars' }, [{ id: 'bars' }]]);
  expect(() => api.use('line')).toThrow('Available: bars, candles');
  // It was the choice all the time.
  api.update({ available: [bars, line] });
  expect([chart.shown, told()]).toEqual(['line', [{ id: 'bars' }, { id: 'line' }]]);
});

test('a list in another order changes nothing', () => {
  const { type, make } = dots();
  const { chart, api, told } = mount({ available: [candles, type], initial: 'acme/dots' });
  api.update({ available: [type, candles] });
  expect([chart.shown, told(), make.mock.calls.length]).toEqual(['acme/dots', [], 1]);
});

test('a new definition of the type that is chosen takes the place of the old one, which is no change', () => {
  const [old, other] = [dots(), dots()];
  const { chart, api, told } = mount({ available: [old.type], initial: 'acme/dots' });
  api.update({ available: [candles, other.type] });
  expect([chart.shown, told(), old.make.mock.calls.length, other.make.mock.calls.length]).toEqual([
    'acme/dots',
    [],
    1,
    1,
  ]);
});

test('color and width reach the line at once', () => {
  const { chart, api, told } = mount({ initial: 'line' });
  const look = () => chart.frame(list)!.lines.map(([, width, color]) => [width, color]);
  const { text } = chart.fake.state.current.theme;
  expect(look()).toEqual([[2, text]]);
  api.update({ color: '#ff0000', lineWidth: 3 });
  expect(look()).toEqual([[3, '#ff0000']]);
  api.update({ color: undefined });
  expect(look()).toEqual([[3, text]]);
  api.update({ lineWidth: undefined });
  expect([look(), told()]).toEqual([[[2, text]], []]);
});

test('update({ controls: false }) builds no new layer', () => {
  const { type, make } = dots();
  const { api } = mount({ available: [type], color: '#ff0000' });
  api.update({ controls: false });
  api.update({ available: [type], color: '#ff0000', lineWidth: 2, onChange: undefined });
  expect(make.mock.calls).toEqual([[{ color: '#ff0000', lineWidth: 2, level: null }]]);
});

test('an update that is wrong changes nothing', () => {
  const { chart, api, told } = mount({ initial: 'line' });
  expect(() => api.update({ available: [bars], lineWidth: 12 })).toThrow('"lineWidth" must be from 0.5 to 10');
  expect([chart.shown, api.now, told()]).toEqual(['line', { id: 'line' }, []]);
});

test('changes out of onChange come in order, and two charts that follow each other come to rest', () => {
  const [seen, first] = [[] as string[], mount()];
  first.api.update({
    onChange({ id }) {
      seen.push(`begin ${id}`);
      if (id === 'line') {
        first.api.use('bars');
      }
      seen.push(`end ${id}`);
    },
  });
  first.api.use('line');
  expect(seen).toEqual(['begin line', 'end line', 'begin bars', 'end bars']);

  const [a, b] = [mount(), mount()];
  a.onChange.mockImplementation((choice) => b.api.use(choice));
  b.onChange.mockImplementation((choice) => a.api.use(choice));
  a.api.use('line');
  expect([a.chart.shown, b.chart.shown, a.told(), b.told()]).toEqual([
    'line',
    'line',
    [{ id: 'line' }],
    [{ id: 'line' }],
  ]);
});

const stored = ({ host }: Pick<ReturnType<typeof mount>, 'host'>) => host.kept.saved.layout?.chartType?.now;

test('nothing is stored until a type is picked, then also the first one', () => {
  const chart = mount();
  expect(chart.host.kept.saved).toEqual({});
  chart.api.use('candles');
  expect([stored(chart), chart.told()]).toEqual([{ id: 'candles' }, []]);
});

test('the module leaves and comes back with what was picked', () => {
  const { chart, host, api, told } = mount();
  api.use('line');
  host.set([]);
  host.set([chartType({ available, controls: false, initial: { id: 'acme/dots' } })]);
  expect([chart.shown, told(), chart.errors]).toEqual(['line', [{ id: 'line' }], []]);
});

/** With this choice stored before the module is there. */
function restored(chosen: unknown, options: Partial<ChartTypeOptions> = {}) {
  const onChange = vi.fn<(choice: TypeChoice) => void>();
  const chart = new TypeChart();
  const { host } = chart.fake;
  host.kept.put('layout', 'chartType', { now: chosen });
  host.set([chartType({ available, controls: false, onChange, ...options })]);
  return { chart, host, api: host.apis.chartType as ChartTypeApi, told: () => onChange.mock.calls.flat() };
}

test('a stored type that this page does not have: the first one, no report, and it stays stored', () => {
  const chart = restored({ id: 'renko', size: 5 });
  expect([chart.chart.shown, chart.api.now, chart.chart.errors, chart.told()]).toEqual([
    'candles',
    { id: 'candles' },
    [],
    [],
  ]);
  expect(stored(chart)).toEqual({ id: 'renko', size: 5 });
  chart.api.use('line');
  expect(stored(chart)).toEqual({ id: 'line' });
});

test('a stored choice that is none is reported once, and the default counts', () => {
  const { chart, api } = restored(5, { initial: 'line' });
  expect(api.now).toEqual({ id: 'line' });
  expect(chart.errors).toEqual(['Module "chartType": The stored "now" is not used: needs the id of a chart type']);
});

test('one of initial that arrives later', () => {
  const { chart, api, told } = mount({ initial: 'acme/dots' });
  api.update({ available: [candles, dots().type] });
  expect([chart.shown, told()]).toEqual(['acme/dots', [{ id: 'acme/dots' }]]);
});

test('after the module has left, use does nothing', () => {
  const { type, make } = dots();
  const { chart, host, api, told } = mount({ available: [...available, type] });
  host.set([]);
  api.use('acme/dots');
  api.update({ lineWidth: 12 });
  expect([chart.shown, api.now, told(), make.mock.calls]).toEqual(['candles', { id: 'candles' }, [], []]);
});

test('a saved type that throws in draw: candles in the next frame, one error, a notice, the choice stays', () => {
  const { chart, host, api, told } = mount({
    available: [...available, dots({ draw: fail }).type],
    initial: 'acme/dots',
  });
  expect([chart.shown, host.notices]).toEqual(['acme/dots', []]);
  for (let i = 0; i < 11; i++) {
    chart.frame(list);
  }
  expect([chart.shown, chart.errors, host.notices]).toEqual(['candles', [ERROR], ['Dots: error']]);
  expect([api.now, told(), host.failed]).toEqual([{ id: 'acme/dots' }, [], []]);
  // Then another one is shown and told, and the notice goes.
  api.use('line');
  expect([chart.shown, told(), host.notices]).toEqual(['line', [{ id: 'line' }], []]);
});

test('use of the failed one tries again, update too, and a new failure is reported again', () => {
  const { type, make } = dots({ draw: fail });
  const { chart, host, api, told } = mount({ available: [candles, type], initial: 'acme/dots' });
  chart.frame(list);
  for (const again of [() => api.use('acme/dots'), () => api.update({})]) {
    again();
    expect([chart.shown, host.notices]).toEqual(['acme/dots', []]);
    chart.frame(list);
    expect([chart.shown, host.notices]).toEqual(['candles', ['Dots: error']]);
  }
  expect([chart.errors, make.mock.calls.length, told()]).toEqual([[ERROR, ERROR, ERROR], 3, []]);
  // Also after another one was there.
  api.use('candles');
  api.use('acme/dots');
  expect([chart.shown, host.notices]).toEqual(['acme/dots', []]);
});

test('a type whose layer() throws has failed at once, at the start and when it is picked', () => {
  const broken = defineChartType({ id: 'acme/dots', name: 'Dots', layer: fail });
  const start = mount({ available: [broken, line] });
  expect([start.chart.shown, start.chart.errors, start.host.notices]).toEqual(['candles', [ERROR], ['Dots: error']]);
  expect([start.api.now, start.told(), start.host.failed]).toEqual([{ id: 'acme/dots' }, [], []]);

  const { chart, host, api, told } = mount({ available: [line, broken] });
  api.use('acme/dots');
  expect([chart.shown, chart.errors, host.notices]).toEqual(['candles', [ERROR], ['Dots: error']]);
  expect([api.now, told()]).toEqual([{ id: 'acme/dots' }, [{ id: 'acme/dots' }]]);
});

test('a page that answers the failure with another type has that one, and no notice', () => {
  const broken = defineChartType({ id: 'acme/dots', name: 'Dots', layer: fail });
  const { chart, host, api, told } = mount({ available: [candles, line, broken] });
  chart.fake.on.report = () => api.use('line');
  api.use('acme/dots');
  // What was told last is what is there.
  expect([chart.shown, api.now, host.notices, told()]).toEqual(['line', { id: 'line' }, [], [{ id: 'line' }]]);
});

test('a type that was left fails late: the line stays', async () => {
  const draw = vi.fn().mockRejectedValueOnce(boom);
  const { chart, host, api } = mount({ available: [line, dots({ draw }).type], initial: 'acme/dots' });
  chart.frame(list);
  api.use('line');
  await new Promise((resolve) => setTimeout(resolve));
  expect([chart.shown, host.notices, chart.errors]).toEqual(['line', [], []]);
  api.use('acme/dots');
  expect(chart.shown).toBe('acme/dots');
  // One that is still there has failed.
  draw.mockRejectedValueOnce(boom);
  chart.frame(list);
  await new Promise((resolve) => setTimeout(resolve));
  expect([chart.shown, host.notices, chart.errors]).toEqual(['candles', ['Dots: error'], [ERROR]]);
});

test('a type that throws in update, range or legend leaves the module in the list', () => {
  for (const name of ['update', 'range', 'legend']) {
    const { chart, host } = mount({ available: [dots({ [name]: fail }).type] });
    chart.frame(list);
    expect([chart.shown, chart.errors, host.failed, host.notices]).toEqual(['candles', [ERROR], [], ['Dots: error']]);
  }
});

test('the notice follows the language', () => {
  const types = chartType({ available: [dots({ draw: fail }).type], controls: false });
  const chart = new TypeChart(types);
  chart.frame(list);
  chart.fake.host.set([
    types,
    fakeModule('polish', ({ setLanguage }) => setLanguage({ ...pl, texts: { ...pl.texts, Dots: 'Kropki' } })),
  ]);
  expect(chart.fake.host.notices).toEqual(['Kropki: błąd']);
  expect(chart.errors).toEqual([ERROR]);
});

/** With a baseline, and bars that the chart has shown. */
function mountLevel(options: Partial<ChartTypeOptions> = {}) {
  const mounted = mount({ available: [candles, line, baseline], ...options });
  return { ...mounted, level: { symbol: 'AAPL', price: 100, lastBar: { time: 1, interval: '1D', open: 20 } } as const };
}

test('the price of a baseline: chosen, onChange once, and the same again is nothing', () => {
  const { chart, api, told, level } = mountLevel({ initial: 'baseline' });
  chart.frame(list);
  api.use('baseline', { level: 100 });
  expect([api.now, told()]).toEqual([{ id: 'baseline', level }, [{ id: 'baseline', level }]]);
  api.use('baseline', { level: 100 });
  api.use('baseline');
  api.use(api.now);
  expect(told()).toHaveLength(1);
  expect(chart.frame(list)!.fills).toHaveLength(1);
  // Another type has none, and the way back does not bring it.
  api.use('line');
  api.use('baseline');
  expect(told().slice(1)).toEqual([{ id: 'line' }, { id: 'baseline' }]);
  expect(chart.frame(list)!.fills).toHaveLength(0);
});

test('a price before there are bars', () => {
  const { api } = mountLevel();
  api.use('baseline', { level: 100 });
  expect(api.now).toEqual({ id: 'baseline', level: { symbol: 'AAPL', price: 100 } });
});

test('a price for a type that takes none, and one that is no number, throw, and nothing changes', () => {
  const { api, told } = mountLevel();
  expect(() => api.use('line', { level: 5 })).toThrow(new TypeError('chartType: "line" takes no level'));
  expect(() => api.use('baseline', { level: NaN })).toThrow(
    new RangeError('chartType: "level" must be a price, got NaN'),
  );
  expect([api.now, told()]).toEqual([{ id: 'candles' }, []]);
});

test('it starts with a saved price, and a broken one is reported', () => {
  const saved = mountLevel();
  const { api, told, chart } = mountLevel({ initial: { id: 'baseline', level: saved.level } });
  expect([api.now, told(), chart.errors]).toEqual([{ id: 'baseline', level: saved.level }, [], []]);
  const broken = mountLevel({ initial: { id: 'baseline', level: { ...saved.level, price: '100' } } as never });
  expect([broken.chart.shown, broken.api.now, broken.chart.errors]).toEqual([
    'baseline',
    { id: 'baseline' },
    [expect.stringContaining('the "level" of "initial" is not used')],
  ]);
  // A type may stop needing one.
  expect(mountLevel({ initial: { id: 'line', level: saved.level } }).api.now).toEqual({ id: 'line' });
});

test('the price of another symbol stays, and is there when the symbol is back', () => {
  const { chart, api, level } = mountLevel({ initial: 'baseline' });
  chart.frame(list);
  api.use('baseline', { level: 100 });
  chart.fake.update({ symbol: 'BTC' });
  expect([chart.frame([...list])!.fills.length, api.now.level]).toEqual([0, level]);
  chart.fake.update({ symbol: 'AAPL' });
  expect(chart.frame([...list])!.fills).toHaveLength(1);
});

test('a price that is given while the next symbol loads is not measured by the bars of the one before', () => {
  const { chart, api } = mountLevel({ initial: 'baseline' });
  chart.frame([...list]);
  chart.fake.state.set({ ...chart.fake.state.current, symbol: 'MSFT', info: null, status: 'loading' });
  api.use('baseline', { level: 300 });
  expect(api.now.level).toEqual({ symbol: 'MSFT', price: 300 });
});

test('another price asks for a new frame, the same one for none', () => {
  const { chart, api } = mountLevel({ initial: 'baseline' });
  chart.frame([...list]);
  const { redraws } = chart.fake;
  api.use('baseline', { level: 100 });
  expect(chart.fake.redraws).toBe(redraws + 1);
  api.use('baseline', { level: 100 });
  expect(chart.fake.redraws).toBe(redraws + 1);
});
