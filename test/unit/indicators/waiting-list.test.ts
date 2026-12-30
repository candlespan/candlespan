// Entries whose indicator is in a list that arrives later.
import { describe, expect, test, vi } from 'vitest';
import {
  ema,
  rsi,
  sma,
  type ActiveIndicator,
  type IndicatorsApi,
  type InputValues,
  type LaterIndicator,
  type SourceState,
} from '../../../src/indicators.ts';
import { language } from '../../../src/i18n.ts';
import { pl } from '../../helpers/pl.ts';
import { element } from '../../helpers/fake-module.ts';
import { fakeLater } from '../../helpers/fake-later.ts';
import { FakeSource } from '../../helpers/fake-source.ts';
import { barsOf, IndicatorChart, indicators } from '../../helpers/indicator-chart.ts';
import { settled } from '../../helpers/later-values.ts';

const bars = barsOf(Array.from({ length: 60 }, (_, i) => 100 + i));
const ID = 'list:4f1c';
const TREND = { id: ID, key: 'trend', name: 'Trend', inputs: { length: 7 } };
const SAVED = [{ id: 'sma', key: 'a' }, TREND, { id: 'rsi', key: 'c' }];
const READY = { status: 'ready' } as const;

const trend = (changes: Partial<LaterIndicator> = {}) => fakeLater({ id: ID, name: 'Trend', pane: 'main', ...changes });
const groupsOf = (...studies: LaterIndicator[]): SourceState['groups'] => [
  { title: { text: 'My list' }, indicators: studies },
];
const unfinished = (text: string): SourceState['groups'] => [
  { title: { text: 'My list' }, indicators: [], unfinished: [{ id: ID, name: 'Trend now', note: { text } }] },
];

/** A chart with a saved list, and the source that its study comes from. */
function chartWith({
  saved = SAVED,
  state = {},
  polish = false,
}: { saved?: ActiveIndicator[]; state?: Partial<SourceState>; polish?: boolean } = {}) {
  const source = new FakeSource();
  source.set(state);
  const onChange = vi.fn<(active: readonly object[]) => void>();
  const module = indicators({ available: [sma, ema, rsi, source], initial: saved, onChange });
  const chart = new IndicatorChart(
    ...(polish
      ? [language({ ...pl, texts: { ...pl.texts, 'no longer in your list': 'nie ma go już na twojej liście' } })]
      : []),
    module,
  );
  const layers = () => chart.frame({ bars }).flatMap(({ layers }) => layers);
  const row = () => layers().find(({ row }) => row?.key === ID)?.row;
  return {
    chart,
    source,
    onChange,
    layers,
    row,
    api: chart.fake.host.apis.indicators as unknown as IndicatorsApi,
    labels: () => layers().map(({ label }) => label),
    stored: () => (chart.fake.host.kept.saved.layout?.indicators as { active?: ActiveIndicator[] } | undefined)?.active,
    /** The list is there, with these. */
    arrive: (...studies: LaterIndicator[]) => source.set({ ...READY, groups: groupsOf(...studies) }),
  };
}

describe('the row while it waits', () => {
  const cases: [title: string, state: Partial<SourceState>, note: object, buttons: string[], polish: string][] = [
    ['loading', {}, { text: 'loading', kind: 'quiet' }, [], 'ładowanie'],
    [
      'failed',
      { status: 'failed' },
      { text: 'not loaded', kind: 'error' },
      ['Try again: Trend', 'Remove Trend'],
      'nie wczytano',
    ],
    [
      'failed, with a reason',
      { status: 'failed', problem: { text: 'sign in' } },
      { text: 'not loaded: sign in', kind: 'error' },
      ['Try again: Trend', 'Remove Trend'],
      'nie wczytano: sign in',
    ],
    [
      'there with a problem, and without it',
      { ...READY, problem: { text: 'one is broken' } },
      { text: 'not loaded: one is broken', kind: 'error' },
      ['Try again: Trend', 'Remove Trend'],
      'nie wczytano: one is broken',
    ],
    [
      'there without it',
      READY,
      { text: 'no longer in your list', kind: 'quiet' },
      ['Remove Trend'],
      'nie ma go już na twojej liście',
    ],
  ];
  test.each(cases)('%s', (_, state, note, buttons, polish) => {
    const { row, chart } = chartWith({ state });
    expect(row()).toMatchObject({ label: 'Trend', note, values: [], always: true });
    expect(row()!.actions!.map(({ label }) => label)).toEqual(buttons);
    expect(chart.errors).toEqual([]);
    expect(chartWith({ state, polish: true }).row()!.note!.text).toBe(polish);
  });

  test('unfinished: the note and the name of the list. Without a name of any kind: the id', () => {
    const state = { ...READY, groups: unfinished('has an error') };
    const { row } = chartWith({ state });
    expect(row()).toMatchObject({
      label: 'Trend now',
      note: { text: 'has an error', kind: 'error' },
      actions: [{ icon: 'remove' }],
    });
    expect(chartWith({ saved: [{ id: ID }] }).row()!.label).toBe(ID);
  });

  test('"Try again" loads the list again, once', () => {
    const { row, source } = chartWith({ state: { status: 'failed' } });
    row()!.actions![0]!.run(element('button'));
    expect(source.reloads).toBe(1);
  });
});

test('the list fails, then an EMA is added: onChange has all four, the waiting one unchanged', () => {
  const { api, source, onChange, stored } = chartWith();
  source.set({ status: 'failed' });
  api.add({ id: 'ema' });
  expect(onChange).toHaveBeenCalledOnce();
  expect(onChange.mock.calls[0]![0]).toMatchObject([{ id: 'sma' }, TREND, { id: 'rsi' }, { id: 'ema' }]);
  expect(onChange.mock.calls[0]![0][1]).toEqual(TREND);
  expect(stored()![1]).toEqual(TREND);
});

test('the list comes late: Trend 7 stands between SMA and RSI, with its key, and nothing is stored for that', () => {
  const { api, labels, arrive, onChange, stored } = chartWith();
  expect(labels()).toEqual(['SMA 20', 'Trend', 'RSI 14']);
  arrive(trend().study);
  expect(labels()).toEqual(['SMA 20', 'Trend 7', 'RSI 14']);
  expect(api.active[1]).toMatchObject({ key: 'trend', id: ID, inputs: { length: 7 } });
  expect([onChange.mock.calls.length, stored()]).toEqual([0, undefined]);
});

test('what does not fit any more takes the default on the chart, and stays as it was saved until the trader changes it', () => {
  for (const [inputs, label, after] of [
    [{ length: 9, gone: 1 }, 'Trend 9', { length: 9, width: 4 }],
    [{ length: 0 }, 'Trend 3', { width: 4 }],
  ] as const) {
    const { api, labels, arrive, stored } = chartWith({ saved: [{ ...TREND, inputs }] });
    arrive(trend().study);
    expect(labels()).toEqual([label]);
    api.add({ id: 'ema' });
    expect(stored()![0]!.inputs).toEqual(inputs);
    api.change(api.active[0]!, { inputs: { width: 4 } });
    expect(stored()![0]).toEqual({ ...TREND, inputs: after });
  }
});

test('a format that this page does not know keeps its settings', () => {
  const { api, stored, source, arrive, labels, row } = chartWith();
  source.set({ ...READY, groups: unfinished('needs a newer version of this page') });
  expect(row()!.note!.text).toBe('needs a newer version of this page');
  api.add({ id: 'ema' });
  expect(stored()![1]).toEqual(TREND);
  arrive(trend().study);
  expect(labels()[1]).toBe('Trend 7');
});

describe('while it is shown', () => {
  /** With its first answer. */
  async function shown() {
    const all = chartWith();
    const { study, calls } = trend();
    all.arrive(study);
    all.layers();
    await settled();
    calls[0]!.answer();
    await settled();
    return { ...all, study, calls };
  }

  test('the list loads again, fails, or comes without it: it stays, and nobody asks its study again', async () => {
    const { source, layers, calls, labels, chart } = await shown();
    const before = layers()[1]!.lines;
    expect(before).toHaveLength(1);
    const states: (() => void)[] = [
      () => source.set({ status: 'loading', groups: [] }),
      () => source.set({ status: 'failed' }),
      () => source.set({ ...READY, groups: [] }),
      () => source.set({ ...READY, problem: { text: 'no' } }),
    ];
    for (const next of states) {
      next();
      expect(labels()).toEqual(['SMA 20', 'Trend 7', 'RSI 14']);
      expect(layers()[1]!.lines).toEqual(before);
      await settled();
    }
    expect([calls.length, calls[0]!.signal.aborted, chart.errors]).toEqual([1, true, []]);
  });

  test('the list is not offered any more: it waits, because nobody would hear that it is taken back, and comes back with the list', async () => {
    const { source, api, labels, row, stored } = await shown();
    api.update({ available: [sma, ema, rsi] });
    expect([labels(), row()!.note!.text, stored()]).toEqual([
      ['SMA 20', 'Trend', 'RSI 14'],
      'not available here',
      undefined,
    ]);
    api.update({ available: [sma, ema, rsi, source] as never });
    expect(labels()).toEqual(['SMA 20', 'Trend 7', 'RSI 14']);
  });

  test('the same study in a new state of the list: no call', async () => {
    const { arrive, calls, study, layers } = await shown();
    arrive(study);
    layers();
    await settled();
    expect(calls).toHaveLength(1);
  });

  test('it stands in unfinished: no line and no value in the next frame, its run has aborted, and nothing is stored', async () => {
    const { source, layers, row, api, calls, onChange, stored } = await shown();
    api.change(api.active[1]!, { inputs: { length: 8 } });
    layers();
    await settled();
    expect(calls.at(-1)!.signal.aborted).toBe(false);
    onChange.mockClear();
    const before = stored();
    source.set({ ...READY, groups: unfinished('stopped by your broker') });
    expect(calls.at(-1)!.signal.aborted).toBe(true);
    expect(layers()[1]).toMatchObject({ lines: [], range: null });
    expect(row()).toMatchObject({ values: [], note: { text: 'stopped by your broker' } });
    expect([onChange.mock.calls.length, stored()]).toEqual([0, before]);
  });

  test('a new version: a run of its own, the same key and place, what was set stays and the rest takes the new default', async () => {
    const { arrive, labels, api, calls, layers } = await shown();
    const next = trend({
      inputs: {
        length: { type: 'integer', label: 'Length', default: 3 },
        size: { type: 'integer', label: 'Size', default: 9 },
        color: { type: 'color', label: 'Color', default: '#00ff00' },
        width: { type: 'number', label: 'Width', default: 2 },
      },
    });
    arrive(next.study);
    expect(labels()).toEqual(['SMA 20', 'Trend 7 9', 'RSI 14']);
    expect(api.active[1]).toMatchObject({ key: 'trend', inputs: { length: 7, size: 9, color: '#00ff00', width: 2 } });
    expect([layers()[1]!.lines, layers()[1]!.texts]).toEqual([[], ['–']]);
    await settled();
    expect([next.calls.length, calls[0]!.signal.aborted]).toEqual([1, true]);
  });

  test('removed, a new version comes, and undo: the new one', async () => {
    const { api, arrive, labels, source } = await shown();
    api.remove(api.active[1]!);
    arrive(trend({ name: 'Better trend' }).study);
    api.undo();
    expect(labels()).toEqual(['SMA 20', 'Better trend 7', 'RSI 14']);
    api.remove(api.active[1]!);
    source.set({ groups: unfinished('stopped by your broker') });
    api.undo();
    expect(labels()).toEqual(['SMA 20', 'Trend now', 'RSI 14']);
  });
});

describe('add', () => {
  test('while the list is on its way: an item at once, that waits, can be removed and not changed', () => {
    const { api, row, arrive, labels } = chartWith({ saved: [] });
    const item = api.add({ id: ID, inputs: { length: 5 } });
    expect(api.active).toEqual([item]);
    expect(row()!.note!.text).toBe('loading');
    expect(() => api.change(item, { inputs: { length: 6 } })).toThrow('is not shown');
    expect(() => api.add({ id: ID, inputs: 5 as never })).toThrow('not an object');
    arrive(trend().study);
    expect(labels()).toEqual(['Trend 5']);
    api.remove(item);
    expect(api.active).toEqual([]);
  });

  test('one that its list does not have, or cannot be used: throws', () => {
    const { api, source } = chartWith({ saved: [], state: READY });
    expect(() => api.add({ id: ID })).toThrow(`Unknown indicator: "${ID}"`);
    source.set({ groups: unfinished('has an error') });
    expect(() => api.add({ id: ID })).toThrow(`Unknown indicator: "${ID}"`);
    expect(() => api.add({ id: 'other:1' })).toThrow('Unknown indicator');
  });

  test('what is stored: only what differs from the defaults, and the name', () => {
    const { api, stored, arrive, onChange } = chartWith({ saved: [] });
    arrive(trend().study);
    const item = api.add({ id: ID, inputs: { length: 7, width: 2 } });
    const entry = { id: ID, key: item.key, name: 'Trend' };
    expect(onChange).toHaveBeenLastCalledWith([{ ...entry, inputs: { length: 7, width: 2 } }]);
    api.change(item, { inputs: { length: 3, width: 1.5 } });
    expect(stored()).toEqual([{ ...entry, inputs: {} }]);
    expect(api.active[0]!.inputs).toMatchObject({ length: 3, width: 1.5 });
    expect(() => api.add({ id: ID, inputs: { length: 0 } })).toThrow('does not take these inputs');
  });
});

test('a list that arrives after the module has left does nothing', () => {
  const { chart, source, api } = chartWith();
  chart.fake.host.set([]);
  source.set({ ...READY, groups: groupsOf(trend().study) });
  expect([source.watchers, api.active[1]!.inputs, chart.errors]).toEqual([0, { length: 7 }, []]);
});

test('two lists with one prefix, and an indicator with the prefix of a list: throw, at the start and in update', () => {
  expect(() => indicators({ available: [new FakeSource(), new FakeSource()] })).toThrow('begin with "list:"');
  const { api, source, labels } = chartWith();
  expect(() => api.update({ available: [sma, source, trend().study] })).toThrow(`Indicator "${ID}" has the prefix`);
  expect(labels()).toEqual(['SMA 20', 'Trend', 'RSI 14']);
  expect(() => api.add({ id: 'ema' })).not.toThrow();
});

test('one whose `read` or `validate` throws costs only its own row, as one of the page does', () => {
  const thrown = () => {
    throw new Error('no');
  };
  // Its defaults have to be right, or its list is not taken at all.
  for (const broken of [
    { read: thrown },
    { validate: ({ length }: InputValues) => (length === 7 ? thrown() : null) },
  ]) {
    const { labels, chart, arrive, row, source } = chartWith();
    arrive({ ...trend().study, ...broken } as LaterIndicator);
    expect(labels()).toEqual(['SMA 20', 'Trend', 'RSI 14']);
    expect(row()!.note).toEqual({ text: 'its settings do not fit any more', kind: 'quiet' });
    expect(chart.errors).toEqual([expect.stringContaining('is not shown: no')]);
    source.tell();
    arrive(trend().study);
    expect(labels()).toEqual(['SMA 20', 'Trend 7', 'RSI 14']);
  }
});
