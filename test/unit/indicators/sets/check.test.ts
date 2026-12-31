// What has changed since a set was saved is said before anything of the chart goes.
import { describe, expect, test, vi } from 'vitest';
import {
  defineIndicator,
  ema,
  indicators,
  rsi,
  sma,
  type AnyIndicator,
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
import type { SourceState } from '../../../../src/indicators/source.ts';
import { fakeLater } from '../../../helpers/fake-later.ts';
import { FakeSource } from '../../../helpers/fake-source.ts';
import { IndicatorChart } from '../../../helpers/indicator-chart.ts';
import { chartWithSets } from '../../../helpers/sets-chart.ts';
import { setsServer } from '../../../helpers/sets-server.ts';

const loaded = () => new Promise((resolve) => setTimeout(resolve));

/** A chart with an SMA, and a set "A" of the trader with these entries. */
async function chartWith(
  active: readonly SetEntry[],
  available: readonly Available[],
  options: Partial<IndicatorsOptions> = {},
) {
  const row: SetRow = {
    id: 'sets',
    rev: 1,
    at: 1,
    value: { version: 1, sets: [{ id: 'mine:a', name: 'A', active }], defaultId: null },
  };
  const save = vi.fn<SetStorage['save']>(async () => row);
  const sets = indicatorSets({ storage: { load: async () => row, save } });
  const chart = new IndicatorChart(
    indicators<Available, never>({
      available: [sma, ...available],
      initial: [{ id: 'sma' }],
      controls: false,
      ...options,
      sets: sets as never,
    }),
  );
  const api = chart.fake.host.apis.indicators as IndicatorsApi & { sets: SetsApi };
  await loaded();
  return {
    save,
    chart,
    api,
    sets: api.sets,
    use: () => api.sets.use(api.sets.now.available[0]!),
    ids: () => api.active.map(({ id }) => id),
  };
}
const own = (changes: Partial<AnyIndicator>) =>
  defineIndicator({ ...rsi, id: 'own', name: 'Own', ...changes } as typeof rsi);

describe('a definition that is another one now', () => {
  test.each<[string, SetEntry, Partial<AnyIndicator>, string[]]>([
    [
      'a value that is not allowed any more',
      { id: 'own', inputs: { length: 7 } },
      { inputs: { ...rsi.inputs, length: { ...rsi.inputs.length, min: 10 } } } as never,
      ['Own 14: Length 7 → 14'],
    ],
    [
      'another pane',
      { id: 'own', pane: 'own', inputs: { length: 14 } },
      { pane: 'main', levels: undefined, range: undefined, decimals: undefined },
      ['Own 14: is drawn over the prices now'],
    ],
    [
      'a pane of its own',
      { id: 'own', pane: 'main', inputs: { length: 14 } },
      {},
      ['Own 14: has a pane of its own now'],
    ],
    ['an input that is gone', { id: 'own', inputs: { length: 14, smooth: 3 } }, {}, ['Own 14: smooth 3 is gone']],
  ])('%s', async (_, entry, changes, reasons) => {
    const { use, ids, api } = await chartWith([entry], [own(changes)]);
    const review = use()!;
    expect([review.reasons, ids()]).toEqual([reasons, ['sma']]);
    review.apply!();
    expect([ids(), api.canUndo]).toEqual([['own'], 'set']);
    api.undo();
    expect(ids()).toEqual(['sma']);
  });

  test('each value is written as a form shows it', async () => {
    const inputs = {
      ...rsi.inputs,
      length: { ...rsi.inputs.length, min: 1500, max: 9000, default: 1500 },
      smooth: { type: 'switch', default: true, label: 'Smooth' },
      raw: { type: 'switch', default: false, label: 'Raw' },
      price: { type: 'source', default: 'close', label: 'Price' },
      kind: { type: 'choice', default: 'a', options: ['a', 'b'], labels: { a: 'Simple' }, label: 'Kind' },
      way: { type: 'choice', default: 'up', options: ['up', 'down'], label: 'Way' },
      // Every object has something under this name.
      basis: { type: 'source', default: 'close', label: 'Basis' },
      type: {
        type: 'choice',
        default: 'constructor',
        options: ['constructor', 'b'],
        labels: { b: 'B' },
        label: 'Type',
      },
    } as const;
    const { use } = await chartWith(
      [
        {
          id: 'own',
          inputs: {
            length: 7.5,
            smooth: 0,
            raw: 'no',
            price: 'last',
            kind: true,
            way: false,
            basis: 'constructor',
            type: 5,
            old: true,
          },
        },
      ],
      [own({ inputs } as never)],
    );
    expect(use()!.reasons.map((reason) => reason.replace(/^Own.*?: /, ''))).toEqual([
      'Length 7.5 → 1500',
      'Smooth 0 → on',
      'Raw no → off',
      'Price last → Close price',
      'Kind on → Simple',
      'Way off → up',
      'Basis constructor → Close price',
      'Type 5 → constructor',
      'old on is gone',
    ]);
  });

  test('of a list where one was deleted the others can come', async () => {
    const { use, ids } = await chartWith([{ id: 'gone', name: 'Breakout' }, { id: 'ema' }], [ema]);
    const review = use()!;
    expect(review.reasons).toEqual([expect.stringMatching(/^Breakout: /)]);
    review.apply!();
    expect(ids()).toEqual(['ema']);
    // Without a name that was saved with it, its id has to do.
    expect((await chartWith([{ id: 'gone' }], [ema])).use()!.reasons).toEqual([expect.stringMatching(/^gone: /)]);
  });

  test('what a page does in `onChange` counts, and there is no way back over it', async () => {
    let react = () => {};
    const own = await chartWith([{ id: 'ema' }], [ema], { onChange: () => react() });
    react = () => {
      react = () => {};
      own.api.add({ id: 'sma' });
    };
    expect(own.use()).toBeNull();
    expect([own.ids(), own.api.canUndo]).toEqual([['ema', 'sma'], null]);
  });
});

describe('one from a list', () => {
  const flow = fakeLater({ id: 'list:a', name: 'Flow' }).study;
  const listOf = (versions: SourceState['versions']): Partial<SourceState> => ({
    status: 'ready',
    versions,
    groups: [{ title: { text: 'Mine' }, indicators: [flow] }],
  });
  const inputs = { length: 3, color: '#3b82f6', width: 1.5 };
  const saved: SetEntry = { id: 'list:a', name: 'Flow', pane: 'own', versionId: 'v1', inputs };
  const withListed = async (entry: SetEntry, versions: SourceState['versions']) => {
    const source = new FakeSource();
    source.set(listOf(versions));
    return { source, ...(await chartWith([entry], [source])) };
  };

  test.each<[string, SourceState['versions'], string[]]>([
    ['the same version', { 'list:a': { versionId: 'v1' } }, []],
    ['another one, with the same inputs', { 'list:a': { versionId: 'v2' } }, ['Flow 3: the indicator has changed']],
    [
      'another one that does not work',
      { 'list:a': { versionId: 'v2', lastWorking: true } },
      ['Flow 3: the indicator has changed, and its last working version runs'],
    ],
    [
      'one that nobody knew when it was saved',
      { 'list:a': { versionId: 'v1' } },
      ['Flow 3: nobody can tell whether the indicator has changed'],
    ],
    ['a list that does not tell', undefined, ['Flow 3: nobody can tell whether the indicator has changed']],
  ])('%s', async (name, versions, reasons) => {
    const { use } = await withListed(name.startsWith('one that') ? { ...saved, versionId: '' } : saved, versions);
    expect(use()?.reasons ?? []).toEqual(reasons);
  });

  test('its version is saved with it', async () => {
    const { api, sets, save } = await withListed(saved, { 'list:a': { versionId: 'v2' } });
    api.add({ id: 'list:a' });
    // The storage of this test keeps what it has.
    await expect(sets.save('B')).rejects.toThrow();
    expect(save.mock.calls[0]![0].value.sets[1]!.active).toMatchObject([{ id: 'sma' }, { ...saved, versionId: 'v2' }]);
  });

  test('that is still loading is saved without a version, and later that is said', async () => {
    for (const versions of [{ 'list:a': { versionId: 'v9' } }, undefined]) {
      const source = new FakeSource();
      const own = chartWithSets(
        indicatorSets({ storage: setsServer().storage }),
        { available: [sma, source] },
        { saved: { layout: { indicators: { active: [{ id: 'list:a', key: 'a', name: 'Flow', inputs: {} }] } } } },
      );
      const set = await own.sets.save('A');
      expect(set.active[0]!.versionId).toBe('');
      source.set(listOf(versions));
      // A list that never tells a version has none to miss.
      expect(own.sets.use(set)?.reasons ?? []).toEqual(
        versions ? ['Flow 3: nobody can tell whether the indicator has changed'] : [],
      );
    }
  });

  test('that was saved once more between the question and the yes is asked about again', async () => {
    const { use, source, ids } = await withListed(saved, { 'list:a': { versionId: 'v2' } });
    const review = use()!;
    source.set(listOf({ 'list:a': { versionId: 'v3' } }));
    expect(review.apply).toThrow('Something has changed since');
    expect(ids()).toEqual(['sma']);
  });

  test('whose list is on its way, or did not come, can be waited for', async () => {
    const source = new FakeSource();
    const { use } = await chartWith([saved], [source]);
    expect(use()).toMatchObject({ active: [], apply: null });
    source.set(listOf({ 'list:a': { versionId: 'v1' } }));
    expect(use()).toBeNull();
  });
});
