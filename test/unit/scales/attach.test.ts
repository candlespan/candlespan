import { afterEach, expect, test, vi } from 'vitest';
import { priceScale, type PriceScaleApi } from '../../../src/scales/attach.ts';
import type { PriceScaleOptions, ScaleChoice } from '../../../src/scales/options.ts';
import { FakeChart } from '../../helpers/fake-module.ts';
import { logScale } from '../../helpers/log-scale.ts';

const log = vi.spyOn(console, 'error');
afterEach(() => expect(log).not.toHaveBeenCalled());

const LINEAR = { scale: 'linear', labels: 'price', since: null } as const;
const LOGARITHMIC = { ...LINEAR, scale: 'logarithmic' } as const;

/** Without the menu, because it needs a DOM. Another module has a logarithm too: only a setting of ours can make the axis linear. */
function mount(options: PriceScaleOptions = {}) {
  const onChange = vi.fn<(choice: Required<ScaleChoice>) => void>();
  const chart = new FakeChart();
  chart.host.set([logScale(), priceScale({ controls: false, onChange, ...options })]);
  return {
    chart,
    host: chart.host,
    api: chart.host.apis.priceScale as PriceScaleApi,
    onChange,
    told: () => onChange.mock.calls.flat(),
    /** What the chart was asked for. */
    scale: () => (chart.host.scale.logarithm ? 'logarithmic' : 'linear'),
    /** The same, without the logarithm. */
    percent: () => ({ labels: chart.host.scale.labels?.name ?? 'price', since: chart.host.scale.since }),
  };
}

test('what are no options throws, and none are the defaults', () => {
  for (const options of [null, 'logarithmic']) {
    expect(() => priceScale(options as never)).toThrow(new TypeError('priceScale: options must be an object'));
  }
  expect(priceScale()).toMatchObject({ name: 'priceScale', title: 'Price scale' });
});

test('the options can be an instance, with onChange as a method of its class', () => {
  const saved: ScaleChoice[] = [];
  class Options {
    controls = false;
    get initial() {
      return LOGARITHMIC;
    }
    onChange(choice: ScaleChoice) {
      saved.push(choice);
    }
  }
  const chart = new FakeChart();
  chart.host.set([priceScale(new Options())]);
  expect(chart.host.scale.logarithm).toBeDefined();
  (chart.host.apis.priceScale as PriceScaleApi).use(LINEAR);
  expect(saved).toEqual([LINEAR]);
});

test('linear at first, whatever a module before it has set, and nobody is told', () => {
  const { chart, api, scale, told } = mount();
  expect([scale(), api.now, told(), chart.errors]).toEqual(['linear', LINEAR, [], []]);
});

test('set gives the chart a logarithm, and tells it once', () => {
  const { host, api, scale, told } = mount();
  api.use(LOGARITHMIC);
  expect([scale(), api.now, told()]).toEqual(['logarithmic', LOGARITHMIC, [LOGARITHMIC]]);
  const { logarithm } = host.scale;
  expect([logarithm!.to(Math.E), logarithm!.from(0), logarithm!.ticks({ min: 9, max: 130 }, 500, 0.01, 40, 0)]).toEqual(
    [1, 1, [10, 15, 20, 30, 40, 60, 80, 100]],
  );
  // Another object would take a drag its scale.
  const { scale: setting } = host;
  api.use(LOGARITHMIC);
  api.use(api.now);
  expect(host.scale).toBe(setting);
  expect(told()).toHaveLength(1);
  api.use(LINEAR);
  expect([scale(), told()]).toEqual(['linear', [LOGARITHMIC, LINEAR]]);
});

test('what a choice does not say changes nothing', () => {
  const { api, scale, told } = mount({ initial: LOGARITHMIC });
  api.use({});
  api.use({ scale: undefined });
  expect([scale(), api.now, told()]).toEqual(['logarithmic', LOGARITHMIC, []]);
});

test('a wrong choice or option throws, and nothing changes', () => {
  const { chart, api, scale, told } = mount({ initial: LOGARITHMIC });
  expect(() => api.use({ scale: 'linear', label: 'percent' } as ScaleChoice)).toThrow(
    'priceScale: unknown field "label"',
  );
  for (const wrong of [{ scale: 'log' }, { labels: 'change' }, { scale: 'linear', since: '12.03.2026' }]) {
    expect(() => api.use(wrong as never)).toThrow(/^priceScale: "(scale|labels|since)" must be/);
  }
  expect(() => api.update({ available: [], controls: 'no' } as never)).toThrow(
    'priceScale: "controls" must be a boolean',
  );
  expect([scale(), api.now, told(), chart.errors]).toEqual(['logarithmic', LOGARITHMIC, [], []]);
});

test('starts with what was saved, and tells nobody', () => {
  const saved = mount({ initial: LOGARITHMIC });
  expect([saved.scale(), saved.api.now, saved.told()]).toEqual(['logarithmic', LOGARITHMIC, []]);
  const wrong = mount({ initial: { scale: 'log' } as never });
  expect([wrong.scale(), wrong.told()]).toEqual(['linear', []]);
  expect(wrong.chart.errors).toMatchObject([
    { code: 'module-error', module: 'priceScale', message: expect.stringContaining('got "log"') },
  ]);
});

const stored = ({ host }: Pick<ReturnType<typeof mount>, 'host'>) => host.kept.saved.layout?.priceScale?.now;

test('nothing is stored until somebody chooses, then also linear', () => {
  const chart = mount();
  expect(chart.host.kept.saved).toEqual({});
  chart.api.use(LINEAR);
  expect([stored(chart), chart.told()]).toEqual([LINEAR, []]);
});

test('the module leaves and comes back with the logarithm', () => {
  const { chart, host, api, scale, told } = mount();
  api.use(LOGARITHMIC);
  host.set([]);
  host.set([priceScale({ controls: false, initial: { scale: 'log' } as never })]);
  expect([scale(), told(), chart.errors]).toEqual(['logarithmic', [LOGARITHMIC], []]);
});

/** With this choice stored before the module is there. */
function restored(chosen: unknown) {
  const [chart, onChange] = [new FakeChart(), vi.fn()];
  const { host } = chart;
  host.kept.put('layout', 'priceScale', { now: chosen });
  host.set([logScale(), priceScale({ controls: false, onChange })]);
  return { chart, host, api: host.apis.priceScale as PriceScaleApi, onChange };
}

test('fields that this version does not know stay stored', () => {
  const chart = restored({ scale: 'logarithmic', labels: 'change' });
  expect([chart.api.now, chart.chart.errors]).toEqual([LOGARITHMIC, []]);
  chart.api.use({ scale: 'linear' });
  expect(stored(chart)).toEqual({ scale: 'linear', labels: 'change' });
});

test('an index, since a day, and back', () => {
  const { host, api, told } = mount();
  api.use({ labels: 'index' });
  expect(host.scale.labels?.name).toBe('index');
  api.use({ since: '2026-03-12' });
  expect([host.scale.labels?.name, host.scale.since]).toEqual(['index', '2026-03-12']);
  api.use({ labels: 'percent' });
  expect(host.scale.labels?.name).toBe('percent');
  api.use({ labels: 'price' });
  expect([host.scale.labels, told().length]).toEqual([undefined, 4]);
});

test('a stored choice without a word that can be used: one report, linear, stored as it was', () => {
  const chart = restored({ scale: 'log' });
  expect([chart.api.now, stored(chart), chart.onChange.mock.calls]).toEqual([LINEAR, { scale: 'log' }, []]);
  expect(chart.chart.errors.map(({ message }) => message)).toEqual([
    'Module "priceScale": The stored "now" is not used: "scale" must be "linear" or "logarithmic", got "log"',
  ]);
});

test('what the chart shows does not change the choice', () => {
  const { chart, host, api, told } = mount({ initial: LOGARITHMIC });
  const { scale } = host;
  for (const shown of ['logarithmic', 'linear'] as const) {
    chart.state.set({ ...chart.state.current, scale: shown });
    expect([api.now, told()]).toEqual([LOGARITHMIC, []]);
    expect(host.scale).toBe(scale);
  }
});

test('available: []: a chart that was logarithmic gets linear and tells it, and set throws', () => {
  const { api, scale, told } = mount({ initial: LOGARITHMIC });
  api.update({ available: ['logarithmic'] });
  expect([scale(), told()]).toEqual(['logarithmic', []]);
  api.update({ available: [] });
  expect([scale(), api.now, told()]).toEqual(['linear', LINEAR, [LINEAR]]);
  expect(() => api.use(LOGARITHMIC)).toThrow('priceScale: "logarithmic" is not in "available"');
  // It was the choice all the time.
  api.update({ available: undefined });
  expect([scale(), api.now, told()]).toEqual(['logarithmic', LOGARITHMIC, [LINEAR, LOGARITHMIC]]);
});

test('percent, a day, and back', () => {
  const { api, percent, told } = mount();
  const steps = [
    [{ labels: 'percent' }, { labels: 'percent', since: null }],
    [{ since: '2026-03-12' }, { labels: 'percent', since: '2026-03-12' }],
    // The day waits until percentages are back.
    [{ labels: 'price' }, { labels: 'price', since: '2026-03-12' }],
    [{ since: undefined }, { labels: 'price', since: '2026-03-12' }],
    [{ since: null }, { labels: 'price', since: null }],
  ] as const;
  for (const [choice, after] of steps) {
    api.use(choice);
    expect([api.now, percent()]).toEqual([
      { scale: 'linear', ...after },
      { ...after, since: after.since ?? undefined },
    ]);
  }
  expect(told()).toEqual([0, 1, 2, 4].map((i) => ({ scale: 'linear', ...steps[i]![1] })));
});

test('one choice is one change, and the same again is none', () => {
  const { chart, host, api, scale, percent, told } = mount();
  const { changes } = chart;
  const choice = { scale: 'logarithmic', labels: 'percent', since: '2026-03-12' } as const;
  api.use(choice);
  expect([scale(), percent(), told(), chart.changes - changes]).toEqual([
    'logarithmic',
    { labels: 'percent', since: '2026-03-12' },
    [choice],
    1,
  ]);
  const setting = host.scale;
  api.use(choice);
  api.use(api.now);
  expect([host.scale === setting, told().length]).toEqual([true, 1]);
});

test('the start: a field that does not fit is reported, and the others count', () => {
  const { chart, api, told } = mount({
    initial: { scale: 'logarithmic', labels: 'change', since: '2026-02-30' } as never,
  });
  expect([api.now, told()]).toEqual([LOGARITHMIC, []]);
  expect(chart.errors.map(({ message }) => message)).toEqual([
    'Module "priceScale": priceScale: a field of "initial" cannot be used: "labels" must be "price", "percent" or "index", got "change"',
    'Module "priceScale": priceScale: a field of "initial" cannot be used: "since" must be a day like "2026-03-12" from 1900 on, or null, got "2026-02-30"',
  ]);
});

test('percent on the axis of a trader who has chosen prices is no choice, and the other way round', () => {
  for (const [chosen, shown] of [
    ['price', 'percent'],
    ['percent', 'price'],
  ] as const) {
    const { chart, api, told } = mount({ initial: { labels: chosen } });
    chart.state.set({ ...chart.state.current, priceLabels: shown });
    expect([api.now.labels, told()]).toEqual([chosen, []]);
  }
});

test('available without percent: prices, which is told, and a day needs no entry in it', () => {
  const { api, percent, told } = mount({ initial: { labels: 'percent', since: '2026-03-12' } });
  api.update({ available: ['logarithmic'] });
  expect([percent().labels, told()]).toEqual(['price', [{ ...LINEAR, since: '2026-03-12' }]]);
  expect(() => api.use({ labels: 'percent' })).toThrow('priceScale: "percent" is not in "available"');
  api.use({ since: '2026-03-13' });
  api.update({ available: undefined });
  expect(percent()).toEqual({ labels: 'percent', since: '2026-03-13' });
});

test('onChange that calls set comes in order, and two charts that follow each other come to rest', () => {
  const [seen, first] = [[] as string[], mount()];
  first.api.update({
    onChange({ scale }) {
      seen.push(`begin ${scale}`);
      if (scale === 'logarithmic') {
        first.api.use(LINEAR);
      }
      seen.push(`end ${scale}`);
    },
  });
  first.api.use(LOGARITHMIC);
  expect(seen).toEqual(['begin logarithmic', 'end logarithmic', 'begin linear', 'end linear']);

  const [a, b] = [mount(), mount()];
  a.onChange.mockImplementation((choice) => b.api.use(choice));
  b.onChange.mockImplementation((choice) => a.api.use(choice));
  a.api.use(LOGARITHMIC);
  expect([a.scale(), b.scale(), a.told(), b.told()]).toEqual([
    'logarithmic',
    'logarithmic',
    [LOGARITHMIC],
    [LOGARITHMIC],
  ]);
});

test('a page that answers the state of the chart with another choice has that one, and hears what is there', () => {
  const { chart, api, scale, told } = mount();
  chart.on.modulesChanged = () => {
    chart.on.modulesChanged = () => {};
    api.use(LINEAR);
  };
  api.use(LOGARITHMIC);
  expect([scale(), api.now, told()]).toEqual(['linear', LINEAR, []]);
});

test('onChange that throws is reported, and the scale stays', () => {
  const { chart, api, scale, onChange } = mount();
  onChange.mockImplementation(() => {
    throw new Error('full');
  });
  api.use(LOGARITHMIC);
  expect([scale(), chart.errors.map(({ message }) => message)]).toEqual([
    'logarithmic',
    ['Module "priceScale": "onChange" threw: full'],
  ]);
});
