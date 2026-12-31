// What a trader saves from one chart and uses on another one.
import { describe, expect, test, vi } from 'vitest';
import { pl } from '../../../helpers/pl.ts';
import { language } from '../../../../src/i18n.ts';
import {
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
  type IndicatorSets,
  type SetAnswer,
  type SetRow,
  type SetsApi,
  type SetStorage,
} from '../../../../src/indicators/sets.ts';
import { IndicatorChart } from '../../../helpers/indicator-chart.ts';
import { rowOf, setNamed, setsServer } from '../../../helpers/sets-server.ts';

function server() {
  let row: SetRow = { id: 'sets', rev: 0, at: 0, value: { version: 1, sets: [], defaultId: null } };
  const storage = {
    load: async () => row,
    save: vi.fn<SetStorage['save']>(async ({ basedOn, value }): Promise<SetAnswer> =>
      basedOn === row.rev ? (row = { id: 'sets', rev: basedOn + 1, at: 1, value }) : row,
    ),
  };
  return { storage, row: () => row };
}
const loaded = () => new Promise((resolve) => setTimeout(resolve));

async function chartWith(
  sets: IndicatorSets,
  options: Partial<IndicatorsOptions> = {},
  ...before: ReturnType<typeof language>[]
) {
  const chart = new IndicatorChart(
    ...before,
    indicators<Available, never>({ available: [sma, ema, rsi], controls: false, ...options, sets: sets as never }),
  );
  const api = chart.fake.host.apis.indicators as IndicatorsApi & { sets: SetsApi };
  await loaded();
  return {
    chart,
    api,
    sets: api.sets,
    titles: () =>
      api.active.map(({ id, inputs, hidden }) => [id, inputs.length, ...(hidden ? ['hidden'] : [])].join(' ')),
  };
}
const page = [{ id: 'trend', name: 'Trend', active: [{ id: 'rsi' }] }];

describe('a set of the trader', () => {
  test('keeps all that counts, and comes onto another chart like this. A change there leaves it', async () => {
    const own = indicatorSets({ storage: server().storage, available: page });
    const a = await chartWith(own, {
      initial: [{ id: 'ema', inputs: { length: 12, color: '#ff0000' } }, { id: 'rsi' }],
    });
    a.api.change(a.api.active[1]!, { hidden: true });
    const morning = await a.sets.save('  Morning ');
    expect(morning).toMatchObject({
      name: 'Morning',
      fixed: false,
      active: [
        { id: 'ema', pane: 'main', inputs: { length: 12, color: '#ff0000' } },
        { id: 'rsi', pane: 'own', hidden: true, inputs: { length: 14 } },
      ],
    });
    expect([morning.id.startsWith('mine:'), 'key' in morning.active[0]!]).toEqual([true, false]);
    const b = await chartWith(own);
    expect(b.sets.now.available.map(({ name }) => name)).toEqual(['Morning', 'Trend']);
    expect(b.sets.use(b.sets.now.available[0]!)).toBeNull();
    expect(b.titles()).toEqual(['ema 12', 'rsi 14 hidden']);
    b.api.change(b.api.active[0]!, { inputs: { length: 9 } });
    expect(b.sets.now.available[0]!.active[0]!.inputs!.length).toBe(12);
    expect(a.titles()).toEqual(['ema 12', 'rsi 14 hidden']);
  });

  test('is renamed, taken anew and deleted, on all charts at once and without a change on any', async () => {
    const { storage, row } = server();
    const own = indicatorSets({ storage });
    const [a, b] = [
      await chartWith(own, { initial: [{ id: 'ema' }] }),
      await chartWith(own, { initial: [{ id: 'sma' }] }),
    ];
    const first = await a.sets.save('B');
    await a.sets.save('a');
    expect(b.sets.now.available.map(({ name }) => name)).toEqual(['a', 'B']);
    const renamed = await b.sets.rename(first, 'Evening');
    const replaced = await b.sets.replace(renamed);
    expect([replaced.id, replaced.name, replaced.active[0]!.id]).toEqual([first.id, 'Evening', 'sma']);
    await expect(a.sets.remove(first)).rejects.toThrow('This set has changed or is gone');
    await a.sets.remove(replaced);
    expect([b.sets.now.available.map(({ name }) => name), row().rev]).toEqual([['a'], 5]);
    expect([a.api.active[0]!.id, b.api.active[0]!.id, a.api.canUndo]).toEqual(['ema', 'sma', null]);
  });

  test('one that waits is saved as it is stored, so nothing of it is lost', async () => {
    const own = indicatorSets({ storage: server().storage });
    const { sets, api, chart } = await chartWith(own);
    chart.fake.host.kept.replace({
      layout: {
        indicators: {
          active: [
            { id: 'gone', key: 'a', name: 'Breakout', inputs: { size: 5 } },
            { id: 'sma', key: 'b', inputs: { length: 20, old: 1 } },
          ],
        },
      },
    })();
    const saved = await sets.save('A');
    expect(saved.active).toMatchObject([
      { id: 'gone', name: 'Breakout', inputs: { size: 5 } },
      { id: 'sma', inputs: { length: 20 }, original: { length: 20, old: 1 } },
    ]);
    expect(sets.use(saved)!.reasons).toEqual([expect.stringContaining('Breakout: ')]);
    expect(api.canUndo).toBeNull();
  });
});

test.each([1, 2])('a save on its way resolves although its chart goes, with %i of them on the page', async (charts) => {
  const { storage, on } = setsServer(undefined, 20);
  const own = indicatorSets({ storage });
  const [a] = [await chartWith(own, { initial: [{ id: 'sma' }] }), ...(charts > 1 ? [await chartWith(own)] : [])];
  const saved = a.sets.save('Morning');
  a.chart.fake.host.set([]);
  expect((await saved).name).toBe('Morning');
  expect(on.row.value.sets).toHaveLength(1);
});

test('a page with a `watch` that throws keeps its indicators', async () => {
  const onError = vi.fn<(error: unknown) => void>();
  const { titles, chart } = await chartWith(
    indicatorSets({
      onError,
      storage: {
        ...server().storage,
        watch: () => {
          throw new Error('no socket');
        },
      },
    }),
    { initial: [{ id: 'sma' }] },
  );
  expect([titles(), chart.errors, onError.mock.calls.length]).toEqual([['sma 20'], [], 1]);
});

describe('nothing is stored', () => {
  test('from an empty chart, without a name, with one that is there, and of the page nothing changes', async () => {
    const { storage } = server();
    const own = indicatorSets({ storage, available: page });
    const { sets, api } = await chartWith(own);
    await expect(sets.save('A')).rejects.toThrow('There is no indicator on this chart');
    api.add({ id: 'sma' });
    await sets.save('A');
    await expect(sets.save(' ')).rejects.toThrow('A set needs a name');
    await expect(sets.save('a')).rejects.toThrow('There is a set with this name');
    const trend = sets.now.available[1]!;
    for (const refused of [sets.rename(trend, 'B'), sets.replace(trend), sets.remove(trend)]) {
      await expect(refused).rejects.toThrow('A set of the page cannot be changed');
    }
    expect(storage.save).toHaveBeenCalledTimes(1);
  });

  test('from a chart with an input that could not be read again, and the other sets stay readable', async () => {
    const { storage, row } = server();
    const own = indicatorSets({ storage });
    const { sets, api, chart } = await chartWith(own);
    api.add({ id: 'sma' });
    await sets.save('Morning');
    // From a layout of a newer version, or a number that JSON has made null.
    chart.fake.host.kept.replace({
      layout: { indicators: { active: [{ id: 'gone', key: 'a', name: 'Gone', inputs: { level: null } }] } },
    })();
    await expect(sets.save('Second')).rejects.toThrow('An indicator on this chart has settings that cannot be saved');
    await expect(sets.replace(sets.now.available[0]!)).rejects.toThrow('cannot be saved');
    const next = await chartWith(indicatorSets({ storage }));
    expect([row().rev, next.sets.now.problem, next.sets.now.available.map(({ name }) => name)]).toEqual([
      1,
      null,
      ['Morning'],
    ]);
  });

  test('from a chart that is gone', async () => {
    const { storage } = server();
    const { sets, chart } = await chartWith(indicatorSets({ storage }), { initial: [{ id: 'sma' }] });
    chart.fake.host.set([]);
    await expect(sets.save('A')).rejects.toThrow('This chart is gone');
    expect(storage.save).not.toHaveBeenCalled();
  });

  test('where the page gives no storage', async () => {
    const { sets } = await chartWith(indicatorSets({ storage: null, available: page }), { initial: [{ id: 'sma' }] });
    expect(sets.now).toMatchObject({ canSave: false, loading: false, problem: null });
    await expect(sets.save('A')).rejects.toThrow('nothing can be saved');
  });

  test('where it is broken: in the language of the chart, and the sets of the page work', async () => {
    const onError = vi.fn<(error: unknown) => void>();
    const broken = { load: () => Promise.reject(new Error('500')), save: () => Promise.reject(new Error('500')) };
    const { sets, titles } = await chartWith(
      indicatorSets({ storage: broken, available: page, onError }),
      { initial: [{ id: 'sma' }] },
      language(pl),
    );
    expect(sets.now).toMatchObject({ canSave: false, loading: false, problem: 'Serwer nie odpowiedział' });
    await expect(sets.save('A')).rejects.toThrow('Serwer nie odpowiedział');
    await expect(sets.reload()).rejects.toThrow('Serwer nie odpowiedział');
    expect(sets.use(sets.now.available[0]!)).toBeNull();
    expect([titles(), onError.mock.calls.length > 0]).toEqual([['rsi 14'], true]);
  });
});

test.each([
  [{}, 'needs either "user" or "storage"'],
  [{ user: 'ann', storage: null }, 'needs either "user" or "storage"'],
  [{ user: '' }, 'user'],
  [{ user: 'ann', sets: [] }, 'unknown option "sets"'],
])('%j throws', (options, message) => {
  expect(() => indicatorSets(options as never)).toThrow(message);
});

test('a set that another device has deleted meanwhile cannot be the one for new charts', async () => {
  const { on, storage } = setsServer(rowOf(1, [setNamed('Morning')]));
  const { sets } = await chartWith(indicatorSets({ storage }));
  const [morning] = sets.now.available;
  on.row = rowOf(2);
  await expect(sets.setDefault(morning!)).rejects.toThrow('This set was changed or deleted on another device');
  expect([on.row.value.defaultId, sets.now.available]).toEqual([null, []]);
});

test('`reload` brings what is new, and rejects with the reason when the server does not answer', async () => {
  const { on, storage } = setsServer(rowOf(1));
  const { sets } = await chartWith(indicatorSets({ storage, onError() {} }));
  on.row = rowOf(2, [setNamed('Morning')]);
  await sets.reload();
  expect(sets.now.available.map(({ name }) => name)).toEqual(['Morning']);
  on.failing = true;
  await expect(sets.reload()).rejects.toThrow('The server did not answer');
  // The old ones stay to be used, and nothing is written over what nobody can read now.
  expect(sets.now).toMatchObject({
    available: [{ name: 'Morning' }],
    canSave: false,
    problem: 'The server did not answer',
  });
});

test('a listener hears that a set is being saved, and nothing after the end of its chart', async () => {
  const { storage } = setsServer(rowOf(1));
  const own = indicatorSets({ storage });
  const [{ chart, sets }, other] = [
    await chartWith(own, { initial: [{ id: 'ema' }] }),
    await chartWith(own, { initial: [{ id: 'sma' }] }),
  ];
  const heard: [boolean, number][] = [];
  sets.watch(() => heard.push([sets.now.saving, sets.now.available.length]));
  await sets.save('Morning');
  expect(heard).toEqual([
    [false, 0],
    [true, 0],
    [false, 1],
  ]);
  chart.fake.host.set([]);
  await other.sets.save('Noon');
  expect(heard).toHaveLength(3);
});
