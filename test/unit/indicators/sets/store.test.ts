// The sets of a trader between the charts and a storage that is slow, lost, broken or shared with another device.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { systemClock } from '../../../../src/clock.ts';
import { added, chosen, readRow, removed, renamed, replaced } from '../../../../src/indicators/sets/book.ts';
import { SetStore } from '../../../../src/indicators/sets/store.ts';
import type { SavedSet, SetAnswer, SetBook, SetRow, SetStorage } from '../../../../src/indicators/sets/stored.ts';
import { setsIn } from '../../../../src/storage/indicator-sets.ts';
import { setsServer } from '../../../helpers/sets-server.ts';
import { memoryTable } from '../../../helpers/storage/memory-table.ts';

const active = [{ id: 'sma' }];
const setOf = (name: string): SavedSet => ({ id: `mine:${name}`, name, active });
const rowOf = (rev: number, ...names: string[]): SetRow => ({
  id: 'sets',
  rev,
  at: rev,
  value: { version: 1, sets: names.map(setOf), defaultId: null },
});
const add = (name: string) => added(`mine:${name}`, name, active);
const settle = () => vi.advanceTimersByTimeAsync(0);

function storeOf(storage: SetStorage) {
  const report = vi.fn<(error: unknown) => void>();
  const store = new SetStore(storage, systemClock, report);
  const end = store.watch(() => {});
  return { store, report, end, names: () => store.state.book.sets.map(({ name }) => name) };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('two tabs', () => {
  test('both save "Morning" at the same moment: one of them, and the other trader reads why', async () => {
    const table = memoryTable();
    const [a, b] = [storeOf(setsIn('ann', table)), storeOf(setsIn('ann', table))];
    await settle();
    const done = Promise.allSettled([
      a.store.change(add('Morning')),
      b.store.change(added('mine:2', '  MORNING ', active)),
    ]);
    await settle();
    expect((await done).map(({ status }) => status)).toEqual(['fulfilled', 'rejected']);
    await expect(b.store.change(added('mine:2', ' morning ', active))).rejects.toThrow('There is a set with this name');
    expect([a.names(), b.names()]).toEqual([['Morning'], ['Morning']]);
  });

  test('two different sets both stay, although the second one was made over an old list', async () => {
    const table = memoryTable();
    const [a, b] = [storeOf(setsIn('ann', table)), storeOf(setsIn('ann', table))];
    await settle();
    await Promise.all([a.store.change(add('A')), b.store.change(add('B'))]);
    expect(b.names()).toEqual(['A', 'B']);
  });

  test('what somebody else has changed is not renamed, replaced or deleted', async () => {
    const table = memoryTable();
    const [a, b] = [storeOf(setsIn('ann', table)), storeOf(setsIn('ann', table))];
    await a.store.change(add('A'));
    await b.store.load();
    const seen = b.store.state.book.sets[0]!;
    await a.store.change(replaced(seen, [{ id: 'rsi' }]));
    for (const edit of [renamed(seen, 'C'), replaced(seen, active), removed(seen), chosen('mine:never', true)]) {
      await expect(b.store.change(edit)).rejects.toThrow('This set was changed or deleted on another device');
    }
    expect(b.store.state.book.sets).toEqual([{ ...seen, active: [{ id: 'rsi' }] }]);
  });
});

describe('a server', () => {
  test('an older answer that comes later says nothing', async () => {
    const answers = [rowOf(8, 'new'), rowOf(7, 'old')];
    const { store, names } = storeOf({ load: async () => answers.shift()!, save: vi.fn<SetStorage['save']>() });
    await settle();
    await store.load();
    expect([answers, names()]).toEqual([[], ['new']]);
  });

  test('without an answer for 15 s it is a problem and the page hears of it. The next answer ends it', async () => {
    let load = (): Promise<SetAnswer> => new Promise(() => {});
    const signals: AbortSignal[] = [];
    const { store, report, names } = storeOf({
      load: ({ signal }) => (signals.push(signal), load()),
      save: vi.fn<SetStorage['save']>(),
    });
    expect(store.state.loading).toBe(true);
    await vi.advanceTimersByTimeAsync(14_999);
    expect(store.state).toMatchObject({ loading: true, problem: null });
    await vi.advanceTimersByTimeAsync(1);
    expect(store.state).toMatchObject({ loading: false, problem: { text: 'The server did not answer' } });
    expect([signals[0]!.aborted, report.mock.calls]).toEqual([
      true,
      [[new Error('indicatorSets: the storage did not answer within 15 s')]],
    ]);
    load = async () => rowOf(1, 'A');
    await store.load();
    expect([store.state.problem, names()]).toEqual([null, ['A']]);
  });

  test('has stored it, and only the answer was lost: it is saved, once', async () => {
    let row = rowOf(0);
    const save = vi.fn<SetStorage['save']>(async ({ basedOn, value }) => {
      row = { id: 'sets', rev: basedOn + 1, at: 1, value };
      throw new Error('offline');
    });
    const { store, names } = storeOf({ load: async () => row, save });
    await settle();
    await store.change(add('A'));
    expect([names(), save.mock.calls.length]).toEqual([['A'], 1]);
  });

  test('has not stored it: the trader reads why, and nothing is there that is not stored', async () => {
    const answers: (() => Promise<SetAnswer>)[] = [
      async () => Promise.reject(new Error('500')),
      async () => ({ refused: { text: 'At most {max} sets', values: { max: 3 } } }),
    ];
    const { store, names, report } = storeOf({ load: async () => rowOf(1, 'A'), save: () => answers.shift()!() });
    await settle();
    await expect(store.change(add('B'))).rejects.toThrow('The server did not answer');
    await expect(store.change(add('B'))).rejects.toMatchObject({
      shown: { text: 'At most {max} sets', values: { max: 3 } },
    });
    // What it refuses is no error of the page.
    expect([names(), store.state.saving, report.mock.calls.length]).toEqual([['A'], false, 1]);
  });

  test('answers with something that nobody can read: nothing is written over it', async () => {
    const save = vi.fn<SetStorage['save']>();
    const { store } = storeOf({ load: async () => ({ ...rowOf(4), value: { version: 2 } }) as never, save });
    await settle();
    await expect(store.change(add('A'))).rejects.toThrow('Your sets need a newer version of this page');
    expect(save).not.toHaveBeenCalled();
  });

  test('tells of something new while it is asked: it is asked once more, and with the last chart no more', async () => {
    let changed = () => {};
    const stop = vi.fn<() => void>();
    const load = vi.fn<SetStorage['load']>(async () => rowOf(1, 'A'));
    const { end } = storeOf({ load, save: vi.fn<SetStorage['save']>(), watch: (tell) => ((changed = tell), stop) });
    changed();
    changed();
    await settle();
    expect(load).toHaveBeenCalledTimes(2);
    end();
    changed();
    await settle();
    expect([load.mock.calls.length, stop.mock.calls.length]).toEqual([2, 1]);
  });

  test('that cannot tell of anything new, because its `watch` throws: the page hears of it, and the sets are there', async () => {
    const { report, names } = storeOf({
      load: async () => rowOf(1, 'A'),
      save: vi.fn<SetStorage['save']>(),
      watch: () => {
        throw new Error('no socket');
      },
    });
    await settle();
    expect([names(), report.mock.calls]).toEqual([['A'], [[new Error('no socket')]]]);
  });

  test('gets what is on its way although the last chart goes, and then nobody asks it any more', async () => {
    const { on, storage } = setsServer(rowOf(0), 100);
    const stop = vi.fn<() => void>();
    const { store, end } = storeOf({ ...storage, watch: () => stop });
    await vi.advanceTimersByTimeAsync(200);
    const done = Promise.all([store.change(add('A')), store.change(add('B'))]);
    end();
    await vi.advanceTimersByTimeAsync(150);
    expect(stop).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(150);
    await done;
    expect([on.row.value.sets.map(({ name }) => name), stop.mock.calls.length]).toEqual([['A', 'B'], 1]);
  });

  test('refuses when no chart is left to say it: the page hears of it', async () => {
    const { store, end, report } = storeOf({
      load: async () => rowOf(0),
      save: async () => ({ refused: { text: 'At most 20 sets' } }),
    });
    await settle();
    const done = store.change(add('A'));
    end();
    await expect(done).rejects.toThrow('At most 20 sets');
    expect(report).toHaveBeenCalledTimes(1);
  });

  test('refuses in another shape: a word for the trader, and the page hears what is wrong', async () => {
    const { store, report } = storeOf({
      load: async () => rowOf(0),
      save: async () => ({ refused: 'At most 20 sets' }) as never,
    });
    await settle();
    await expect(store.change(add('A'))).rejects.toThrow('The server did not answer');
    expect(String(report.mock.calls[0]![0])).toContain('has to refuse with { refused: { text } }');
  });

  test('fails to load beside a save that works: no problem is left', async () => {
    const { on, storage } = setsServer(rowOf(1, 'A'), 100);
    const { store, names } = storeOf(storage);
    await vi.advanceTimersByTimeAsync(200);
    const done = store.change(add('B'));
    await vi.advanceTimersByTimeAsync(10);
    Object.assign(on, { failing: true, ms: 10 });
    void store.load();
    await vi.advanceTimersByTimeAsync(50);
    expect(store.state.problem).not.toBeNull();
    await vi.advanceTimersByTimeAsync(100);
    await done;
    expect([store.state.problem, names()]).toEqual([null, ['A', 'B']]);
  });

  test('loses the answer, and another device saves right after: only what was changed has to be there', async () => {
    const { on, storage } = setsServer(rowOf(1, 'A'));
    const other = (book: SetBook) => ({
      ...on.row,
      rev: on.row.rev + 1,
      value: { ...book, sets: [...book.sets, setOf(`theirs ${on.row.rev}`)] },
    });
    const { store, names } = storeOf({
      ...storage,
      async save(change, call) {
        await storage.save(change, call);
        on.row = other(on.row.value);
        throw new Error('offline');
      },
    });
    await settle();
    await store.change(add('B'));
    await store.change(renamed(setOf('A'), 'C'));
    await store.change(removed({ ...setOf('A'), name: 'C' }));
    await store.change(chosen('mine:B', true));
    expect([names(), store.state.book.defaultId]).toEqual([
      ['B', 'theirs 2', 'theirs 4', 'theirs 6', 'theirs 8'],
      'mine:B',
    ]);
  });

  test('has something else in the place of what was changed: that is no success', async () => {
    const { on, storage } = setsServer(rowOf(1, 'A'));
    const { store } = storeOf({
      ...storage,
      async save() {
        on.row = { ...rowOf(2, 'A'), value: { ...rowOf(2).value, sets: [{ ...setOf('A'), name: 'Theirs' }] } };
        throw new Error('offline');
      },
    });
    await settle();
    await expect(store.change(renamed(setOf('A'), 'C'))).rejects.toThrow('The server did not answer');
  });

  test('loses the answer, and another device deletes another set right after: it is still saved', async () => {
    const { on, storage } = setsServer(rowOf(1, 'A', 'B'));
    const { store, names } = storeOf({
      ...storage,
      async save(change, call) {
        await storage.save(change, call);
        on.row = { ...on.row, rev: 3, value: removed(setOf('B'))(on.row.value) };
        throw new Error('offline');
      },
    });
    await settle();
    await store.change(renamed(setOf('A'), 'C'));
    expect(names()).toEqual(['C']);
  });

  test('never gets the choice for new charts: that is no success', async () => {
    const { storage } = setsServer(rowOf(1, 'A'));
    const { store } = storeOf({ ...storage, save: () => Promise.reject(new Error('offline')) });
    await settle();
    await expect(store.change(chosen('mine:A', true))).rejects.toThrow('The server did not answer');
    expect(store.state.book.defaultId).toBeNull();
  });

  test('is asked again by a chart that comes right after the last one has gone', async () => {
    for (let turns = 0; turns < 12; turns++) {
      const load: SetStorage['load'] = ({ signal }) =>
        new Promise((resolve, reject) => {
          signal.addEventListener('abort', () => reject(new Error('aborted')));
          setTimeout(resolve, 10, rowOf(1, 'A'));
        });
      const { store, end } = storeOf({ load, save: vi.fn<SetStorage['save']>() });
      end();
      for (let i = 0; i < turns; i++) {
        await Promise.resolve();
      }
      store.watch(() => {});
      await vi.advanceTimersByTimeAsync(100);
      expect([turns, store.state.loading]).toEqual([turns, false]);
    }
  });
});

describe('charts that come and go', () => {
  test('all share one connection and one answer', async () => {
    const load = vi.fn<SetStorage['load']>(async () => rowOf(1, 'A'));
    const watch = vi.fn<NonNullable<SetStorage['watch']>>(() => () => {});
    const { store } = storeOf({ load, watch, save: vi.fn<SetStorage['save']>() });
    store.watch(() => {});
    await settle();
    store.watch(() => {});
    await settle();
    expect([load.mock.calls.length, watch.mock.calls.length]).toEqual([1, 1]);
  });

  test('one that comes while the last change of the one before is on its way asks for what is new', async () => {
    const { storage } = setsServer(rowOf(0), 100);
    const load = vi.fn<SetStorage['load']>(storage.load);
    const { store, end } = storeOf({ ...storage, load });
    await vi.advanceTimersByTimeAsync(200);
    const done = store.change(add('A'));
    end();
    store.watch(() => {});
    await vi.advanceTimersByTimeAsync(200);
    await done;
    expect(load).toHaveBeenCalledTimes(2);
  });

  test('the last one that goes stops a load, which is no error and no problem for the next one', async () => {
    const signals: AbortSignal[] = [];
    const { store, end, report } = storeOf({
      load: ({ signal }) => (signals.push(signal), new Promise(() => {})),
      save: vi.fn<SetStorage['save']>(),
    });
    end();
    await settle();
    expect([signals.map(({ aborted }) => aborted), report.mock.calls, store.state]).toMatchObject([
      [true],
      [],
      { loading: true, problem: null },
    ]);
  });

  test('each hears that something is being saved, and one that goes meanwhile hears nothing more', async () => {
    const { store } = storeOf(setsServer(rowOf(0)).storage);
    await settle();
    const heard: boolean[] = [];
    const other = vi.fn<() => void>();
    let endOther = () => {};
    store.watch(() => {
      heard.push(store.state.saving);
      endOther();
    });
    endOther = store.watch(other);
    await store.change(add('A'));
    expect([heard, other.mock.calls]).toEqual([[true, false], []]);
  });

  test('a page that is seen again asks for what is new, until the last chart has gone', async () => {
    const page = Object.assign(new EventTarget(), { hidden: true });
    vi.stubGlobal('document', page);
    const load = vi.fn<SetStorage['load']>(async () => rowOf(1, 'A'));
    const { end } = storeOf({ load, save: vi.fn<SetStorage['save']>() });
    const loads = async (hidden: boolean) => {
      page.hidden = hidden;
      page.dispatchEvent(new Event('visibilitychange'));
      await settle();
      return load.mock.calls.length;
    };
    expect([await loads(true), await loads(false)]).toEqual([1, 2]);
    end();
    expect(await loads(false)).toBe(2);
    vi.unstubAllGlobals();
  });
});

test('a list that is old, because the server does not answer now, is written over nothing', async () => {
  const { on, storage } = setsServer(rowOf(1, 'A'));
  const save = vi.fn<SetStorage['save']>(storage.save);
  const { store, names } = storeOf({ ...storage, save });
  await settle();
  on.failing = true;
  await store.load();
  await expect(store.change(add('B'))).rejects.toThrow('The server did not answer');
  expect([save.mock.calls, names()]).toEqual([[], ['A']]);
});

test('a server where somebody else is always first: after five times the trader reads that it was not stored', async () => {
  let rev = 1;
  const save = vi.fn<SetStorage['save']>(async () => rowOf(++rev, 'A'));
  const { store } = storeOf({ load: async () => rowOf(rev, 'A'), save });
  await settle();
  await expect(store.change(add('B'))).rejects.toThrow('This set was changed or deleted on another device');
  expect(save).toHaveBeenCalledTimes(5);
});

test('a set keeps its name in other letters, and does not take the one of another set', () => {
  const { value } = rowOf(1, 'morning', 'Noon');
  const [seen] = value.sets;
  expect(renamed(seen!, 'Morning')(value).sets.map(({ name }) => name)).toEqual(['Morning', 'Noon']);
  expect(() => renamed(seen!, 'NOON')(value)).toThrow('There is a set with this name');
});

test('loses the answer to a new name, and another device chooses a set for new charts right after: it is still saved', async () => {
  const { on, storage } = setsServer(rowOf(1, 'A', 'B'));
  const { store } = storeOf({
    ...storage,
    async save(change, call) {
      await storage.save(change, call);
      on.row = { ...on.row, rev: 3, value: chosen('mine:B', true)(on.row.value) };
      throw new Error('offline');
    },
  });
  await settle();
  await store.change(renamed(setOf('A'), 'C'));
  expect([store.state.book.sets[0]!.name, store.state.book.defaultId]).toEqual(['C', 'mine:B']);
});

describe('`removeLocalData` in another tab', () => {
  test.each([
    ['and nothing since', []],
    ['and one set since', ['New']],
  ])('%s: the old sets go here too, and it can save again', async (_, since) => {
    let table = memoryTable();
    const time = () => Date.now();
    const { store, names } = storeOf({
      load: (call) => setsIn('ann', table, time).load(call),
      save: (change, call) => setsIn('ann', table, time).save(change, call),
    });
    for (const name of ['A', 'B', 'C']) {
      await store.change(add(name));
    }
    table = memoryTable();
    await vi.advanceTimersByTimeAsync(1000);
    const other = storeOf(setsIn('ann', table, time));
    for (const name of since) {
      await other.store.change(add(name));
    }
    await store.load();
    expect(names()).toEqual(since);
    await store.change(add('Noon'));
    expect(names()).toEqual([...since, 'Noon']);
  });

  test('an empty answer that a save has overtaken takes nothing away', async () => {
    const answers: ((row: SetRow) => void)[] = [];
    const { store, names } = storeOf({
      load: () => new Promise((resolve) => void answers.push(resolve)),
      save: async ({ basedOn, value }) => ({ id: 'sets', rev: basedOn + 1, at: 1, value }),
    });
    answers.shift()!(rowOf(0));
    await settle();
    void store.load();
    await store.change(add('A'));
    answers.shift()!(rowOf(0));
    await settle();
    expect(names()).toEqual(['A']);
  });
});

describe('what a storage has answered', () => {
  const book = (value: object) => () =>
    readRow({ id: 'sets', rev: 1, at: 1, value: { ...rowOf(1, 'A').value, ...value } });
  test('inputs are texts, numbers and switches', () => {
    const sets = [{ ...setOf('A'), active: [{ id: 'sma', inputs: { length: 9, color: 'red', dashed: false } }] }];
    expect(book({ sets })()).toMatchObject({ id: 'sets', value: { sets } });
  });
  test('fields that nobody knows yet stay', () => {
    const set = { ...setOf('A'), color: 'red' };
    expect(book({ sets: [set], theirs: 5 })()).toMatchObject({ value: { sets: [set], theirs: 5 } });
  });
  test.each([
    { sets: null },
    { sets: [setOf('A'), setOf('A')] },
    { sets: [{ ...setOf('A'), active: [] }] },
    { sets: [{ ...setOf('A'), name: '' }] },
    { sets: [{ ...setOf('A'), id: '' }] },
    { sets: [{ ...setOf('A'), active: [{ id: 'sma', inputs: { length: {} } }] }] },
    { sets: [{ ...setOf('A'), active: [{}] }] },
    { sets: [{ ...setOf('A'), active: [{ id: 'sma' }, {}] }] },
    { defaultId: 5 },
    { version: 0 },
  ] as Partial<Record<keyof SetBook, unknown>>[])('%j cannot be read', (value) => {
    expect(book(value)).toThrow('Your sets cannot be read. Nothing was deleted');
  });
  test.each([null, 'x', {}, { ...rowOf(1), rev: -1 }, { ...rowOf(1), rev: 1.5 }, { ...rowOf(1), at: 'now' }])(
    '%j is no row',
    (row) => {
      expect(() => readRow(row)).toThrow('Your sets cannot be read. Nothing was deleted');
    },
  );
});

test('a deleted set is no more the one for new charts, and another one stays it', () => {
  const value = { ...rowOf(1, 'A', 'B').value, defaultId: 'mine:A' };
  expect([removed(setOf('A'))(value).defaultId, removed(setOf('B'))(value).defaultId]).toEqual([null, 'mine:A']);
});
