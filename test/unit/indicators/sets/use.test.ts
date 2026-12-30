// A set in the place of all indicators of a chart, and back.
import { describe, expect, test, vi } from 'vitest';
import { pl } from '../../../helpers/pl.ts';
import { language } from '../../../../src/i18n.ts';
import {
  defineIndicator,
  ema,
  indicators as plain,
  macd,
  rsi,
  sma,
  type ActiveIndicator,
  type Available,
  type IndicatorsApi,
  type IndicatorsOptions,
} from '../../../../src/indicators.ts';
import { indicatorSets, type PresetSet, type SetsApi } from '../../../../src/indicators/sets.ts';
import { FakeSource } from '../../../helpers/fake-source.ts';
import { barsOf, IndicatorChart } from '../../../helpers/indicator-chart.ts';
import { chartWithSets } from '../../../helpers/sets-chart.ts';
import { rowOf, setNamed, setsServer } from '../../../helpers/sets-server.ts';
import { stubPage } from '../../../helpers/stub-page.ts';

const bars = barsOf(Array.from({ length: 60 }, (_, i) => 100 + Math.sin(i)));
const TREND: PresetSet = {
  id: 'trend',
  name: 'Trend',
  active: [
    { id: 'ema', inputs: { length: 12 } },
    { id: 'ema', inputs: { length: 26 } },
    { id: 'rsi', hidden: true },
  ],
};

function chartWith(
  options: Partial<IndicatorsOptions> = {},
  sets: readonly PresetSet[] = [TREND],
  ...before: ReturnType<typeof language>[]
) {
  const module = plain<Available, never>({
    available: [sma, ema, rsi, macd],
    controls: false,
    ...options,
    sets: indicatorSets({ storage: null, available: sets }) as never,
  });
  const chart = new IndicatorChart(...before, module);
  const { kept } = chart.fake.host;
  const api = chart.fake.host.apis.indicators as IndicatorsApi & { sets: SetsApi };
  const labels = () => chart.frame({ bars }).flatMap(({ layers }) => layers.map(({ label }) => label));
  const stored = () => (kept.saved.layout?.indicators as { active?: readonly ActiveIndicator[] } | undefined)?.active;
  return { chart, kept, api, sets: api.sets, labels, stored, first: () => api.sets.now.available[0]! };
}

describe('use', () => {
  test('takes the place of all indicators at once, and one undo brings back the same ones', () => {
    const onChange = vi.fn<(active: readonly ActiveIndicator[]) => void>();
    const { api, sets, labels, stored, first } = chartWith({ initial: [{ id: 'macd' }], onChange });
    const before = api.active;
    expect(sets.use(first())).toBeNull();
    expect(labels()).toEqual(['EMA 12', 'EMA 26', 'RSI 14']);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect([api.canUndo, api.active.map(({ hidden = false }) => hidden)]).toEqual(['set', [false, false, true]]);
    expect(new Set(api.active.map(({ key }) => key)).size).toBe(3);
    api.undo();
    expect([api.active, api.canUndo, labels()]).toEqual([before, null, ['MACD 12 26 9']]);
    expect(onChange).toHaveBeenCalledTimes(2);
    // The list of the page counts again, and nothing of it is stored.
    expect(stored()).toBeUndefined();
  });

  test('a second time it has keys of its own, so nothing goes on with a calculation of before', () => {
    const { api, sets, first } = chartWith();
    sets.use(first());
    const keys = api.active.map(({ key }) => key);
    sets.use(first());
    expect(api.active.filter(({ key }) => keys.includes(key))).toEqual([]);
  });

  test('over a list of the layout and one of the person', () => {
    for (const home of ['layout', 'person'] as const) {
      const { kept, sets, api, first } = chartWith();
      kept.replace({ [home]: { indicators: { active: [{ id: 'sma', key: 'a' }] } } })();
      const saved = kept.saved;
      sets.use(first());
      expect(api.active).toHaveLength(3);
      api.undo();
      expect([kept.saved, api.active.map(({ key }) => key)]).toEqual([saved, ['a']]);
    }
  });

  test('the row of the undo has the name of a set of the trader as it was written, and that of the page translated', async () => {
    stubPage();
    const words = language({ locale: 'pl', texts: { Trend: 'Kierunek' } });
    const own = chartWithSets(
      indicatorSets({ storage: setsServer(rowOf(1, [setNamed('Trend')])).storage, available: [TREND] }),
      { controls: true },
      { before: [words] },
    );
    await new Promise((resolve) => setTimeout(resolve));
    const said = () =>
      own.chart
        .frame({ bars })
        .flatMap(({ layers }) => layers.map(({ label }) => label))
        .filter((label) => label?.startsWith('Indicators of'));
    const [mine, ofPage] = own.sets.now.available;
    own.sets.use(mine!);
    expect(said()).toEqual(['Indicators of Trend']);
    own.sets.use(ofPage!);
    expect(said()).toEqual(['Indicators of Kierunek']);
    vi.unstubAllGlobals();
  });

  test('nothing where the page has fixed the list, and a set that is gone is none', () => {
    const { chart, sets, first } = chartWith();
    const item = first();
    sets.update({ available: [{ ...TREND, name: 'Other' }] });
    expect(() => sets.use(item)).toThrow('This set has changed or is gone');
    sets.update({ available: undefined });
    expect([sets.now.available, chart.errors]).toEqual([[], []]);
    expect(() => sets.use(item)).toThrow('This set has changed or is gone');
  });
});

test('a list that the page has fixed, or a chart that is gone, takes no set', () => {
  const { chart, api, kept, sets, first } = chartWith({ initial: [{ id: 'macd' }] });
  const item = first();
  kept.setFixed(['indicators.active']);
  expect(() => sets.use(item)).toThrow('The indicators of this chart cannot be changed');
  kept.setFixed([]);
  chart.fake.host.set([]);
  expect(() => sets.use(item)).toThrow('The indicators of this chart cannot be changed');
  expect(api.active.map(({ id }) => id)).toEqual(['macd']);
});

describe('what is not as the set has it', () => {
  test('is said first, and the chart stays until somebody takes the rest', () => {
    const { api, sets, first, labels } = chartWith({
      initial: [{ id: 'sma' }],
      denied: { rsi: 'Not for your account' },
    });
    const review = sets.use(first())!;
    expect(review.reasons).toEqual(['RSI: Not for your account']);
    expect(review.active.map(({ id, inputs }) => `${id} ${inputs!.length}`)).toEqual(['ema 12', 'ema 26']);
    expect([labels(), api.canUndo]).toEqual([['SMA 20'], null]);
    review.apply!();
    expect([labels(), api.canUndo]).toEqual([['EMA 12', 'EMA 26'], 'set']);
    api.undo();
    expect(labels()).toEqual(['SMA 20']);
  });

  test('a yes to something that has changed since is none', () => {
    const changes: ((own: ReturnType<typeof chartWith>) => void)[] = [
      ({ api }) => void api.add({ id: 'macd' }),
      ({ api }) => api.update({ denied: { ema: 'Not for your account' } }),
      ({ sets }) => sets.update({ available: [{ ...TREND, active: [{ id: 'rsi' }] }] }),
      ({ kept }) => kept.replace({})(),
    ];
    for (const change of changes) {
      const own = chartWith({ denied: { rsi: 'Not for your account' } });
      const review = own.sets.use(own.first())!;
      change(own);
      const before = own.api.active;
      expect(review.apply).toThrow(/changed/);
      expect(own.api.active).toEqual(before);
    }
  });

  test('with nothing that can be used there is no yes', () => {
    const { sets, first } = chartWith({ denied: { rsi: 'Not for your account' } }, [
      { id: 'one', name: 'One', active: [{ id: 'rsi' }] },
    ]);
    expect(sets.use(first())).toMatchObject({ active: [], apply: null });
  });

  test('a layout that is opened while an indicator checks its inputs keeps its own list', () => {
    let open = () => {};
    const own = defineIndicator({ ...sma, id: 'own', validate: () => (open(), null) });
    const { kept, api, sets, first } = chartWith({ available: [own, sma] }, [
      { id: 'one', name: 'One', active: [{ id: 'own' }] },
    ]);
    open = () => {
      open = () => {};
      kept.replace({ layout: { indicators: { active: [{ id: 'sma', key: 'theirs' }] } } })();
    };
    expect(() => sets.use(first())).toThrow('The chart was changed while the set was checked');
    expect(api.active.map(({ key }) => key)).toEqual(['theirs']);
  });

  test('in the language of the chart', () => {
    const own = language({ ...pl, texts: { ...pl.texts, 'Not for your account': 'Nie na tym koncie' } });
    const { sets, first } = chartWith({ denied: { rsi: 'Not for your account' } }, [TREND], own);
    expect(sets.use(first())!.reasons).toEqual(['RSI: Nie na tym koncie']);
  });
});

describe('the sets of the page', () => {
  test('are a copy, and `watch` tells of others', () => {
    const own = [{ id: 'one', name: 'One', active: [{ id: 'rsi', inputs: { length: 7 } }] }];
    const { sets } = chartWith({}, own);
    own[0]!.active[0]!.inputs.length = 8;
    expect(sets.now.available).toEqual([
      { id: 'page:one', name: 'One', fixed: true, active: [{ id: 'rsi', inputs: { length: 7 } }] },
    ]);
    const seen: string[][] = [];
    const end = sets.watch(() => seen.push(sets.now.available.map(({ name }) => name)));
    sets.update({});
    sets.update({ available: [TREND] });
    end();
    sets.update({ available: [] });
    expect(seen).toEqual([['One'], ['Trend']]);
  });

  test.each([
    [[{ id: '', name: 'A', active: [{ id: 'sma' }] }], 'each set needs an "id" and a "name"'],
    [[{ id: 'a', name: ' ', active: [{ id: 'sma' }] }], 'each set needs an "id" and a "name"'],
    [[{ id: 'a', name: 'A', active: [] }], 'the set "a" needs a list "active" with an indicator'],
    [[{ id: 'a', name: 'A', active: [{}] }], 'an indicator of the set "a" has no id'],
    [
      [{ id: 'a', name: 'A', active: [{ id: 'sma', input: {} }] }],
      '"sma" of the set "a" has the unknown field "input"',
    ],
    [
      [{ id: 'a', name: 'A', active: [{ id: 'sma', inputs: 5 }] }],
      'the inputs of "sma" of the set "a" must be an object',
    ],
    [[TREND, TREND], 'the set "trend" is there twice'],
    ['trend', '"available" must be a list of sets'],
  ])('%j throws', (available, message) => {
    expect(() => indicatorSets({ storage: null, available: available as never })).toThrow(message);
  });

  test('an id and an input that no indicator has are told once, and the chart goes on', () => {
    const wrong = [{ id: 'a', name: 'A', active: [{ id: 'smaa' }, { id: 'sma', inputs: { size: 5 } }, { id: 'rsi' }] }];
    const { chart, labels } = chartWith({ initial: [{ id: 'sma' }] }, wrong);
    expect(chart.errors).toEqual([
      expect.stringContaining('The set "page:a" does not fit: "smaa" is not in "available"'),
      expect.stringContaining(
        'The set "page:a" does not fit: "sma" is not in "available", or does not take these inputs',
      ),
    ]);
    expect(labels()).toEqual(['SMA 20']);
  });

  test('one that this trader may not use, or whose list is still on its way, is no mistake of the page', () => {
    const later = [{ id: 'a', name: 'A', active: [{ id: 'rsi' }, { id: 'list:a' }] }];
    const { chart } = chartWith(
      { available: [sma, rsi, new FakeSource()] as never, denied: { rsi: 'Not for your account' } },
      later,
    );
    expect(chart.errors).toEqual([]);
  });

  test('without a storage nothing loads, and nobody can save', () => {
    expect(chartWith().sets.now).toMatchObject({
      canSave: false,
      loading: false,
      saving: false,
      problem: null,
      defaultId: null,
    });
  });

  test('a listener that throws is told to the page, and the others hear it all the same', () => {
    const { chart, sets } = chartWith();
    sets.watch(() => {
      throw new Error('mine');
    });
    const heard = vi.fn<() => void>();
    sets.watch(heard);
    sets.update({ available: [] });
    expect([chart.errors, heard.mock.calls.length]).toEqual([Array(2).fill('Module "indicators": mine'), 2]);
  });
});
