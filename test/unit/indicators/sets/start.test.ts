// The set for new charts: it comes to a chart that nobody has touched, or not at all.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  defineIndicator,
  ema,
  indicators,
  rsi,
  sma,
  type Available,
  type IndicatorsApi,
  type IndicatorsOptions,
} from '../../../../src/indicators.ts';
import {
  indicatorSets,
  type SetEntry,
  type SetRow,
  type SetsApi,
  type SetStorage,
} from '../../../../src/indicators/sets.ts';
import { chartWithSets } from '../../../helpers/sets-chart.ts';
import { rowOf as serverRow, setNamed, setsServer } from '../../../helpers/sets-server.ts';
import { IndicatorChart } from '../../../helpers/indicator-chart.ts';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const page = [{ id: 'trend', name: 'Trend', active: [{ id: 'rsi' }] }] as const;
const rowOf = (defaultId: string | null, active: readonly SetEntry[] = [{ id: 'ema' }]): SetRow => ({
  id: 'sets',
  rev: 1,
  at: 1,
  value: { version: 1, sets: [{ id: 'mine:a', name: 'Morning', active }], defaultId },
});

/** A chart of the page with an SMA. The sets come after `wait` ms. */
function begin({
  row = rowOf('mine:a'),
  wait = 0,
  saved,
  options,
}: { row?: SetRow; wait?: number; saved?: object; options?: Partial<IndicatorsOptions> } = {}) {
  const load = () => new Promise<SetRow>((resolve) => void setTimeout(resolve, wait, row));
  const save = vi.fn<SetStorage['save']>(async ({ basedOn, value }) => ({
    id: 'sets',
    rev: basedOn + 1,
    at: 2,
    value,
  }));
  const chart = new IndicatorChart();
  const { host } = chart.fake;
  if (saved) {
    host.kept.replace(saved)();
  }
  Object.defineProperty(chart.fake.whole.saving, 'now', { get: () => host.kept.saved });
  const sets = indicatorSets({ storage: { load, save }, available: page });
  host.set([
    indicators<Available, never>({
      available: [sma, ema, rsi],
      initial: [{ id: 'sma' }],
      controls: false,
      ...options,
      sets: sets as never,
    }),
  ]);
  const api = host.apis.indicators as IndicatorsApi & { sets: SetsApi };
  return { chart, host, api, save, notices: () => host.notices, ids: () => api.active.map(({ id }) => id).join() };
}
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

describe('a new chart', () => {
  test('begins with it, and one undo brings the list of the page back', async () => {
    const { ids, api } = begin();
    await pass(1);
    expect([ids(), api.canUndo]).toEqual(['ema', 'set']);
    api.undo();
    await pass(3000);
    expect(ids()).toBe('sma');
  });

  test('also with one of the page, and with none it stays as it is', async () => {
    const [preset, none] = [begin({ row: rowOf('page:trend') }), begin({ row: rowOf(null) })];
    await pass(3000);
    expect([preset.ids(), none.ids(), none.notices()]).toEqual(['rsi', 'sma', []]);
  });

  test('waits for it no longer than two seconds, and says once it is known that there is one', async () => {
    const [early, late, none] = [begin({ wait: 1900 }), begin({ wait: 2100 }), begin({ wait: 2100, row: rowOf(null) })];
    await pass(3000);
    expect([early.ids(), late.ids()]).toEqual(['ema', 'sma']);
    expect([early.notices(), late.notices(), none.notices()]).toEqual([
      [],
      ['Morning is not on this chart: it came too late'],
      [],
    ]);
  });

  test('that somebody has given another symbol meanwhile does not jump, and a line says why', async () => {
    const { chart, ids, notices } = begin({ wait: 500 });
    await pass(100);
    chart.fake.update({ symbol: 'MSFT' });
    await pass(3000);
    expect([ids(), notices()]).toEqual(['sma', ['Morning is not on this chart: it came too late']]);
  });

  test('beside another one, whose sets are here already, gets it at once', async () => {
    const own = indicatorSets({ storage: setsServer(serverRow(1, [setNamed('Morning')], 'mine:Morning'), 10).storage });
    chartWithSets(own);
    await pass(100);
    const second = chartWithSets(own);
    await pass(0);
    expect(second.ids()).toBe('ema');
  });

  test('that hears of something else than another symbol meanwhile is still one that nobody has touched', async () => {
    const { chart, ids } = begin({ wait: 500 });
    await pass(100);
    chart.fake.update({});
    await pass(3000);
    expect(ids()).toBe('ema');
  });

  test('whose trader makes the first set and chooses it for new charts is none any more', async () => {
    const { api, ids } = begin({ row: rowOf(null) });
    await pass(100);
    await api.sets.setDefault(api.sets.now.available[0]!);
    await pass(3000);
    expect([ids(), api.canUndo]).toEqual(['sma', null]);
  });

  test('says once why the set did not come, and not again when something else changes', async () => {
    const { api, notices } = begin({ wait: 2100 });
    await pass(3000);
    expect(notices()).toHaveLength(1);
    api.add({ id: 'rsi' });
    await pass(100);
    await api.sets.setDefault(api.sets.now.available[1]!);
    void api.sets.reload();
    await pass(3000);
    expect(notices()).toEqual([]);
  });

  test('that is gone before its set comes gets nothing', async () => {
    const { chart, host, notices } = begin({ wait: 100 });
    host.set([]);
    await pass(3000);
    expect([notices(), chart.errors]).toEqual([[], []]);
  });

  test('whose trader takes it back does not get it again with the next visit', async () => {
    const first = begin();
    await pass(1);
    first.api.undo();
    const next = begin({ saved: JSON.parse(JSON.stringify(first.host.kept.saved)) });
    await pass(3000);
    expect([next.ids(), next.notices()]).toEqual(['sma', []]);
  });

  test('a storage that fails: nobody knows whether there is one, so there is no line', async () => {
    const own = chartWithSets(
      indicatorSets({
        onError() {},
        storage: { load: () => Promise.reject(new Error('500')), save: vi.fn<SetStorage['save']>() },
      }),
    );
    await pass(3000);
    expect([own.ids(), own.host.notices, own.sets.now.problem]).toEqual(['sma', [], 'The server did not answer']);
  });

  test('keeps the list of the page if something of the set is another one now, and says why', async () => {
    const locked = begin({ options: { denied: { ema: 'Not for your account' } } });
    const gone = begin({ row: rowOf('page:old') });
    await pass(3000);
    expect([locked.ids(), locked.notices()]).toEqual([
      'sma',
      ['Morning is not on this chart: EMA: Not for your account'],
    ]);
    expect([gone.ids(), gone.notices()]).toEqual(['sma', ['The set for new charts is gone']]);
    locked.api.add({ id: 'rsi' });
    expect(locked.notices()).toEqual([]);
  });
});

test.each<[string, Parameters<typeof begin>[0], (own: ReturnType<typeof begin>) => void]>([
  ['with an empty list that was saved', { saved: { layout: { indicators: { active: [] } } } }, () => {}],
  ['with something else that was saved', { saved: { layout: { volume: { height: 0.4 } } } }, () => {}],
  ['with a list of the person', { saved: { person: { indicators: { active: [] } } } }, () => {}],
  ['that somebody has changed meanwhile', {}, ({ api }) => void api.add({ id: 'rsi' })],
  ['that has opened a layout meanwhile, also one with nothing in it', {}, ({ host }) => host.kept.replace({})()],
  ['whose list the page has fixed', {}, ({ host }) => host.kept.setFixed(['indicators.active'])],
])('not on a chart %s', async (_, given, change) => {
  const own = begin({ ...given, wait: 100 });
  change(own);
  const before = own.ids();
  await pass(3000);
  expect([own.ids(), own.api.canUndo, own.notices()]).toEqual([before, null, []]);
});

test('an indicator of the page that opens a layout while it is checked: the layout stays, and the page hears of it', async () => {
  let open = () => {};
  const own = defineIndicator({ ...ema, validate: () => (open(), null) });
  const { host, ids, chart } = begin({ wait: 100, options: { available: [sma, own, rsi] } });
  open = () => {
    open = () => {};
    host.kept.replace({ layout: { indicators: { active: [{ id: 'sma', key: 'theirs' }] } } })();
  };
  await pass(3000);
  expect([ids(), chart.errors]).toEqual([
    'sma',
    [expect.stringContaining('The chart was changed while the set was checked')],
  ]);
});

test('is chosen and cleared without a change of any chart, and goes with its set', async () => {
  const {
    api: { sets },
    ids,
    save,
  } = begin({ row: rowOf(null) });
  await pass(3000);
  const [mine, trend] = sets.now.available;
  await sets.setDefault(trend!);
  expect([sets.now.defaultId, ids()]).toEqual(['page:trend', 'sma']);
  await sets.setDefault(null);
  expect(sets.now.defaultId).toBeNull();
  await sets.setDefault(mine!);
  await sets.remove(mine!);
  expect([sets.now.defaultId, save.mock.calls.length]).toEqual([null, 4]);
});
