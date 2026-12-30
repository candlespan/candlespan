import { expect, test, vi } from 'vitest';
import type { LaterIndicator } from '../../../src/indicators/later.ts';
import { Library, type LibraryAround } from '../../../src/scripts/library.ts';
import type { ReadStorage, ScriptId, StoredScript } from '../../../src/scripts/types.ts';
import { stored } from '../../helpers/scripts/stored.ts';
import { FakeClock } from '../../helpers/fake-clock.ts';

/** Promises settle, no time passes. */
const settled = () => new Promise((done) => setTimeout(done));

/** The study of a script, one per version. */
const studies = new Map<string, LaterIndicator<ScriptId>>();
const studyOf: LibraryAround['studyOf'] = ({ id, name, versionId, program: { definition } }) => {
  const study = studies.get(versionId) ?? { ...definition, id, name, run: () => new Promise(() => {}) };
  studies.set(versionId, study);
  return study;
};

interface Call {
  readonly signal: AbortSignal;
  answer(answer: unknown): Promise<unknown>;
  fail(reason: unknown): Promise<unknown>;
}

/** A storage whose answers come when the test says so. */
function setup(more: Partial<ReadStorage> = {}) {
  const calls: Call[] = [];
  const clock = new FakeClock();
  const around = {
    studyOf: vi.fn(studyOf),
    title: vi.fn(() => 'My scripts'),
    clock,
    report: vi.fn(),
    changed: vi.fn(),
  };
  const storage: ReadStorage = {
    load: (signal) =>
      new Promise((resolve, reject) => {
        calls.push({
          signal,
          answer: (answer) => (resolve(answer as StoredScript[]), settled()),
          fail: (reason) => (reject(reason), settled()),
        });
      }),
    ...more,
  };
  const library = new Library(storage, around);
  const reports = () => around.report.mock.calls.map(([error]) => (error as Error).message);
  return { ...around, calls, library, reports };
}

const mine = stored();
const other = stored({ id: 'script:5b2d', versionId: 'v5', name: 'Trend' });
const anna = stored({ id: 'script:77aa', versionId: 'v7', name: 'Levels', author: 'Anna' });
const bob = stored({ id: 'script:88bb', versionId: 'v8', name: 'Range', author: 'Bob' });
const studyAt = (script: StoredScript) => studyOf(script as Parameters<typeof studyOf>[0], script.name);
const loading = { status: 'loading', groups: [], scripts: [] };
const notRead = { text: 'it cannot be read' };

test('nothing is loaded before load()', () => {
  const watch = vi.fn();
  const { calls, library, clock, changed } = setup({ watch });
  expect(library.list).toEqual(loading);
  expect(watch).not.toHaveBeenCalled();
  expect(clock.waiting).toBe(0);
  expect(calls).toEqual([]);
  library.load();
  expect(calls).toHaveLength(1);
  expect(library.list).toEqual(loading);
  expect(changed).not.toHaveBeenCalled();
});

test('two of mine, one of Anna: the groups', async () => {
  const { calls, library, changed, clock } = setup();
  library.load();
  // Mine come first, wherever they stand, then the authors in the order in which they come.
  await calls[0]!.answer([bob, mine, anna, other, { ...bob, id: 'script:99cc', versionId: 'v9' }]);
  const { list } = library;
  expect(list).toMatchObject({ status: 'ready', scripts: [bob, mine, anna, other, { id: 'script:99cc' }] });
  expect(list.problem).toBeUndefined();
  expect(list.groups).toEqual([
    { title: { text: 'My scripts' }, indicators: [studyAt(mine), studyAt(other)], unfinished: [] },
    {
      title: { text: 'From {author}', values: { author: 'Bob' } },
      indicators: [studyAt(bob), expect.objectContaining({ id: 'script:99cc' })],
      unfinished: [],
    },
    { title: { text: 'From {author}', values: { author: 'Anna' } }, indicators: [studyAt(anna)], unfinished: [] },
  ]);
  // A chart asks the study of before again if it gets another object.
  expect(list.groups[0]!.indicators[0]).toBe(studyAt(mine));
  expect(library.list).toBe(list);
  expect(changed).toHaveBeenCalledTimes(1);
  expect(clock.waiting).toBe(0);
});

test('no scripts, or only those of an author: no group without a script', async () => {
  const { calls, library } = setup();
  library.load();
  await calls[0]!.answer([]);
  expect(library.list).toEqual({ status: 'ready', groups: [], scripts: [] });
  library.load();
  await calls[1]!.answer([anna]);
  expect(library.list.groups.map(({ title }) => title.values)).toEqual([{ author: 'Anna' }]);
});

test('renew with the title "Eigene", and with another study', async () => {
  const { calls, library, title, changed, studyOf } = setup();
  const { list } = library;
  // Nothing is there that could be another one.
  library.renew();
  expect(library.list).toBe(list);
  library.load();
  await calls[0]!.answer([mine, anna]);
  const before = library.list;
  title.mockReturnValue('Eigene');
  const blocked = { ...studyAt(mine) };
  studyOf.mockImplementation((script) => (script.id === mine.id ? blocked : studyAt(script)));
  library.renew();
  expect(library.list).toEqual({
    ...before,
    groups: [{ ...before.groups[0]!, title: { text: 'Eigene' } }, before.groups[1]],
  });
  expect(library.list.groups[0]!.indicators[0]).toBe(blocked);
  expect(library.list.scripts).toBe(before.scripts);
  expect(changed).toHaveBeenCalledTimes(2);
  expect(calls).toHaveLength(1);
});

test('two loads, the first one answers last: the second one counts, and the first signal has aborted', async () => {
  const { calls, library, changed, report, clock } = setup();
  library.load();
  library.load();
  expect(calls.map(({ signal }) => signal.aborted)).toEqual([true, false]);
  await calls[1]!.answer([mine]);
  await calls[0]!.answer([other]);
  expect(library.list.scripts).toEqual([mine]);
  library.load();
  library.load();
  await calls[2]!.fail(new Error('aborted'));
  await calls[3]!.answer([mine, other]);
  expect(library.list.scripts).toEqual([mine, other]);
  expect(changed).toHaveBeenCalledTimes(2);
  expect(report).not.toHaveBeenCalled();
  // Not even the clock of one that was overtaken goes on.
  expect(clock.waiting).toBe(0);
});

test('a storage that loads again when it hears of the end: the newest load counts', async () => {
  const { calls, library, clock } = setup();
  library.load();
  calls[0]!.signal.addEventListener('abort', () => library.load());
  library.load();
  expect(calls.map(({ signal }) => signal.aborted)).toEqual([true, false]);
  // Also when the time has ended it.
  calls[1]!.signal.addEventListener('abort', () => library.load());
  clock.advance(60_000);
  expect(calls.map(({ signal }) => signal.aborted)).toEqual([true, true, false]);
  expect(library.list).toEqual(loading);
  await calls[2]!.answer([mine]);
  expect(library.list.scripts).toEqual([mine]);
});

test('load fails: failed. Fails later: the list stays, and report hears of it', async () => {
  const { calls, library, changed, reports } = setup();
  library.load();
  await calls[0]!.fail(new Error('503'));
  expect(library.list).toEqual({ status: 'failed', groups: [], scripts: [] });
  expect(reports()).toEqual(['"load" failed: 503']);
  // "Try again" shows that something happens.
  library.load();
  expect(library.list).toEqual(loading);
  await calls[1]!.answer([mine]);
  expect(library.list.status).toBe('ready');
  expect(changed).toHaveBeenCalledTimes(3);
  const { list } = library;
  library.load();
  expect(library.list).toBe(list);
  await calls[2]!.fail(new Error('504'));
  expect(library.list).toBe(list);
  expect(changed).toHaveBeenCalledTimes(3);
  expect(reports()).toEqual(['"load" failed: 503', '"load" failed: 504']);
});

test('destroy by whoever hears that it loads again: nothing is asked for', async () => {
  const { calls, library, changed } = setup();
  library.load();
  await calls[0]!.fail(new Error('503'));
  changed.mockImplementation(() => library.destroy());
  library.load();
  library.load();
  expect(calls).toHaveLength(1);
});

test('load throws, or gives no list: failed', async () => {
  const thrown = setup({
    load: () => {
      throw new Error('boom');
    },
  });
  thrown.library.load();
  await settled();
  expect(thrown.library.list.status).toBe('failed');
  expect(thrown.reports()).toEqual(['"load" failed: boom']);
  expect(thrown.clock.waiting).toBe(0);
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();
  for (const answer of [
    undefined,
    null,
    '<html>',
    {},
    { scripts: [mine] },
    { refused: 'no' },
    { refused: { text: 5 } },
    { refused: { text: 'no' }, scripts: {} },
    proxy,
  ]) {
    const { calls, library, reports } = setup();
    library.load();
    // A promise takes no revoked proxy.
    await (answer === proxy ? calls[0]!.answer({ refused: proxy }) : calls[0]!.answer(answer));
    expect(library.list).toEqual({ status: 'failed', groups: [], scripts: [] });
    expect(reports()).toEqual([expect.stringContaining('"load" failed: ')]);
  }
});

test('load throws in a load out of the one before: failed, and not loading for good', async () => {
  const load = vi.fn((_signal: AbortSignal): Promise<StoredScript[]> => {
    throw new Error('no session');
  });
  const told = setup({ load, watch: (changed) => (changed(), () => {}) });
  told.library.load();
  expect(told.library.list.status).toBe('failed');
  expect(load).toHaveBeenCalledTimes(1);
  // The same when the end of a load asks for the next one.
  const ended = setup({ load });
  load.mockImplementationOnce(
    (signal) => new Promise(() => signal.addEventListener('abort', () => ended.library.load())),
  );
  ended.library.load();
  ended.library.load();
  expect(ended.library.list.status).toBe('failed');
  expect(load).toHaveBeenCalledTimes(3);
  for (const { reports, clock } of [told, ended]) {
    expect(reports()).toEqual(['"load" failed: no session']);
    expect(clock.waiting).toBe(0);
  }
});

test('60 s without an answer: failed, and the signal has aborted', async () => {
  const { calls, library, clock, reports } = setup();
  library.load();
  clock.advance(59_999);
  expect(library.list.status).toBe('loading');
  expect(calls[0]!.signal.aborted).toBe(false);
  clock.advance(1);
  expect(library.list.status).toBe('failed');
  expect(calls[0]!.signal.aborted).toBe(true);
  expect(reports()).toEqual(['"load" failed: no answer within 60 seconds']);
  await calls[0]!.answer([mine]);
  expect(library.list.status).toBe('failed');
  expect(reports()).toHaveLength(1);
});

test('refused with a part of the scripts: they are there, with the problem', async () => {
  const { calls, library, report } = setup();
  library.load();
  const refused = { text: 'Those of {author} are not there', values: { author: 'Anna' } };
  await calls[0]!.answer({ refused, scripts: [mine, { ...other, version: 0 }] });
  // The storage knows more about it than we do.
  expect(library.list).toMatchObject({ status: 'ready', problem: refused, scripts: [mine] });
  expect(report).toHaveBeenCalledTimes(1);
  // The next list is whole again.
  library.load();
  await calls[1]!.answer([mine, other]);
  expect(library.list.problem).toBeUndefined();
});

test('refused with values that no text can have: the text, the values that are right, and the scripts', async () => {
  const text = 'Those of {author} are not there';
  const cases = [
    [
      { author: null, count: 2, by: 'ACME', ids: ['a'] },
      { count: 2, by: 'ACME' },
    ],
    [5, undefined],
    ['Anna', undefined],
    [{ author: 'Anna' }, { author: 'Anna' }],
  ];
  for (const [values, shown] of cases) {
    const { calls, library } = setup();
    library.load();
    await calls[0]!.answer({ refused: { text, values }, scripts: [mine, anna] });
    expect(library.list).toMatchObject({ status: 'ready', scripts: [mine, anna] });
    expect(library.list.problem).toEqual({ text, values: shown });
  }
});

test('refused without: failed, with the problem', async () => {
  const { calls, library, report, reports } = setup();
  const refused = { text: 'Not in your country' };
  library.load();
  // As JSON can have it.
  await calls[0]!.answer({ refused: { ...refused, values: null }, scripts: null });
  expect(library.list).toEqual({ status: 'failed', problem: refused, groups: [], scripts: [] });
  expect(report).not.toHaveBeenCalled();
  library.load();
  expect(library.list).toEqual(loading);
  await calls[1]!.answer([mine]);
  // Later it is a load that has failed, as any other.
  const { list } = library;
  library.load();
  await calls[2]!.answer({ refused: { text: 'Not in {country}', values: { country: 'Poland' } } });
  expect(library.list).toBe(list);
  expect(reports()).toEqual(['"load" failed: Not in Poland']);
});

test('one broken script, one id twice: the others, a problem, one report for 10 loads', async () => {
  const { calls, library, reports } = setup();
  const broken = { ...stored({ id: 'script:0bad', versionId: 'v0' }), version: 0 };
  for (let i = 0; i < 10; i++) {
    library.load();
    // Nobody knows which of the two is the right one.
    await calls[i]!.answer([mine, broken, other, anna, { ...other, versionId: 'v6' }]);
    expect(library.list).toMatchObject({ status: 'ready', problem: notRead, scripts: [mine, anna] });
  }
  expect(library.list.groups.flatMap(({ indicators }) => indicators.map(({ id }) => id))).toEqual([mine.id, anna.id]);
  expect(reports()).toEqual([
    '"script:0bad" (v0): "version" has to be a whole number from 1 on',
    '"script:5b2d" (v5): its id is there twice',
    '"script:5b2d" (v6): its id is there twice',
  ]);
  library.load();
  await calls[10]!.answer([mine, other, anna]);
  expect(library.list).toMatchObject({ status: 'ready', scripts: [mine, other, anna] });
  expect(library.list.problem).toBeUndefined();
});

test('one id twice, and one of the two is broken: none of them, or an older version draws its line', async () => {
  const { calls, library, reports } = setup();
  const broken = { ...mine, version: 0, versionId: 'v4' };
  library.load();
  await calls[0]!.answer([mine, other, broken]);
  expect(library.list).toMatchObject({ status: 'ready', problem: notRead, scripts: [other] });
  library.load();
  await calls[1]!.answer([broken, mine, other]);
  expect(library.list).toMatchObject({ status: 'ready', problem: notRead, scripts: [other] });
  expect(reports()).toEqual([
    '"script:4f1c" (v4): "version" has to be a whole number from 1 on',
    '"script:4f1c" (v3): its id is there twice',
  ]);
});

test('program null, format 2, an unknown kind of plot: in unfinished of their group with their notes, no problem and no report', async () => {
  const { calls, library, report, studyOf } = setup();
  const { program } = mine;
  const never = { ...other, program: null };
  const next = { ...anna, program: { ...program, format: 2 } };
  const area = {
    ...bob,
    author: undefined,
    program: { ...program, definition: { ...program!.definition, plots: { turn: { type: 'area' } } } },
  };
  library.load();
  await calls[0]!.answer([mine, never, next, area]);
  expect(library.list.status).toBe('ready');
  expect(library.list.problem).toBeUndefined();
  const newer = { text: 'needs a newer version of this page' };
  expect(library.list.groups).toEqual([
    {
      title: { text: 'My scripts' },
      indicators: [studyAt(mine)],
      unfinished: [
        { id: never.id, name: 'Trend', note: { text: 'has an error' } },
        { id: area.id, name: 'Range', note: newer },
      ],
    },
    {
      title: { text: 'From {author}', values: { author: 'Anna' } },
      indicators: [],
      unfinished: [{ id: next.id, name: 'Levels', note: newer }],
    },
  ]);
  expect(library.list.scripts.map(({ id }) => id)).toEqual([mine.id, never.id, next.id, area.id]);
  expect(studyOf.mock.calls.map(([{ id }]) => id)).toEqual([mine.id]);
  expect(report).not.toHaveBeenCalled();
});

test('watch of the storage: another load', async () => {
  const end = vi.fn();
  const watch = vi.fn((_changed: () => void) => end);
  const { calls, library, reports } = setup({ watch });
  library.load();
  library.load();
  expect(watch).toHaveBeenCalledTimes(1);
  const [changed] = watch.mock.calls[0]!;
  await calls[1]!.answer([mine]);
  changed();
  expect(calls).toHaveLength(3);
  await calls[2]!.answer([mine, other]);
  expect(library.list.scripts).toEqual([mine, other]);
  expect(end).not.toHaveBeenCalled();
  library.destroy();
  expect(end).toHaveBeenCalledTimes(1);
  // Of a storage that does not end it.
  changed();
  expect(calls).toHaveLength(3);
  library.destroy();
  expect(end).toHaveBeenCalledTimes(1);
  expect(reports()).toEqual([]);
});

test('destroy while the storage begins to be watched: its end is called, and nothing is loaded', () => {
  const end = vi.fn();
  const { calls, library } = setup({ watch: () => (library.destroy(), end) });
  library.load();
  expect(end).toHaveBeenCalledTimes(1);
  library.destroy();
  expect(end).toHaveBeenCalledTimes(1);
  expect(calls).toEqual([]);
});

test('watch throws, or gives no function for its end: reported, and the list loads', async () => {
  const thrown = setup({
    watch: () => {
      throw new Error('no socket');
    },
  });
  thrown.library.load();
  await thrown.calls[0]!.answer([mine]);
  expect(thrown.library.list.status).toBe('ready');
  expect(thrown.reports()).toEqual(['"watch" failed: no socket']);
  thrown.library.destroy();
  expect(thrown.reports()).toHaveLength(1);
  const wrong = setup({ watch: (() => ({})) as unknown as ReadStorage['watch'] });
  wrong.library.load();
  wrong.library.destroy();
  expect(wrong.reports()).toEqual([expect.stringContaining('"watch" failed: ')]);
});

test('a storage that tells a change as soon as it is watched is asked once', async () => {
  const { calls, library } = setup({ watch: (changed) => (changed(), () => {}) });
  library.load();
  expect(calls).toHaveLength(1);
  await calls[0]!.answer([mine]);
  expect(library.list.status).toBe('ready');
});

test('a storage that is an instance of a class', async () => {
  class Shelf implements ReadStorage {
    private readonly scripts = [mine];
    ended = 0;
    async load() {
      return this.scripts;
    }
    watch() {
      const before = this.ended;
      return () => void (this.ended = before + 1);
    }
  }
  const shelf = new Shelf();
  const library = new Library(shelf, setup());
  library.load();
  await settled();
  expect(library.list.scripts).toEqual([mine]);
  library.destroy();
  expect(shelf.ended).toBe(1);
});

test('destroy in the middle of a load: no change comes', async () => {
  const { calls, library, changed, report, clock } = setup();
  library.load();
  library.destroy();
  expect(calls[0]!.signal.aborted).toBe(true);
  expect(clock.waiting).toBe(0);
  await calls[0]!.answer([mine]);
  expect(library.list).toEqual(loading);
  expect(changed).not.toHaveBeenCalled();
  expect(report).not.toHaveBeenCalled();
});

test('put: a new script comes last, the next version takes the place of the one before, and nothing is asked for', async () => {
  const { calls, library, changed } = setup();
  library.load();
  await calls[0]!.answer([mine, anna]);
  library.put(other);
  const next = stored({ version: 4, versionId: 'v4', basedOn: 'v3' });
  library.put(next);
  expect(library.list.scripts).toEqual([next, anna, other]);
  expect(library.list.groups[0]!.indicators).toEqual([studyAt(next), studyAt(other)]);
  expect([calls.length, changed.mock.calls.length]).toEqual([1, 3]);
});

test('put while a list is on its way: that one does not know the script, so it is asked for again', async () => {
  const { calls, library } = setup();
  library.load();
  await calls[0]!.answer([mine]);
  library.load();
  library.put(other);
  expect(calls.map(({ signal }) => signal.aborted)).toEqual([true, true, false]);
  await calls[1]!.answer([mine]);
  expect(library.list.scripts).toEqual([mine, other]);
});
