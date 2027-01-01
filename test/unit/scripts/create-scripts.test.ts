import { expect, test, vi } from 'vitest';
import type { LaterIndicator } from '../../../src/indicators/later.ts';
import { createScripts } from '../../../src/scripts/create-scripts.ts';
import type { ScriptId, ScriptList, ScriptsOptions, StoredScript } from '../../../src/scripts/types.ts';
import { BrowserTabs } from '../../helpers/scripts/browser-tabs.ts';
import { FakeFrames } from '../../helpers/scripts/fake-frame.ts';
import { fakeChannel } from '../../helpers/scripts/fake-port.ts';
import { barsOf, NEVER, problem, TOO_SLOW, valuesOf } from '../../helpers/scripts/runs-setup.ts';
import { stored } from '../../helpers/scripts/stored.ts';
import { FakeClock } from '../../helpers/fake-clock.ts';

const symbol = { id: 'A1', name: 'ACME', tickSize: 0.01, timezone: 'UTC', intervals: [] };
const BLOCKED = problem('stopped by your broker', { again: 'bars' });
const settled = () => new Promise((resolve) => setTimeout(resolve));
const [a, b] = [
  stored({ id: 'script:a', versionId: 'a3', name: 'A' }),
  stored({ id: 'script:b', versionId: 'b3', name: 'B' }),
];
/** The next version, with another program. */
const newer = (script: StoredScript): StoredScript => ({
  ...script,
  version: 4,
  versionId: `${script.id} 4`,
  source: `${script.source} `,
  program: { ...script.program!, version: 4, code: `${script.program!.code} ` },
});

function setup(options: Partial<ScriptsOptions> = {}, first: ScriptList = [a, b]) {
  const clock = new FakeClock();
  const frames = new FakeFrames();
  const page = { list: first, leave: () => {}, isWatched: false };
  const load = vi.fn<(signal: AbortSignal) => Promise<ScriptList>>(() => Promise.resolve(page.list));
  const onError = vi.fn<(error: unknown) => void>();
  const outside = {
    time: () => 0,
    clock,
    openFrame: frames.open,
    channel: fakeChannel,
    openTab: new BrowserTabs().open,
    page: {
      visible: () => true,
      onLeave: (run: () => void) => {
        Object.assign(page, { leave: run, isWatched: true });
        return () => void (page.isWatched = false);
      },
    },
  };
  const scripts = createScripts(
    { sandbox: '/sandbox.html', storage: { load }, onError, ...options } as ScriptsOptions,
    outside,
  );
  const heard = vi.fn<() => void>();
  const studies = () => scripts.state.groups.flatMap(({ indicators }) => indicators);
  const study = (id: ScriptId) => studies().find((each) => each.id === id)!;
  const run = (study: LaterIndicator, count = 5) => {
    const answered = study.run(
      { bars: barsOf(count), complete: true, symbol, interval: '1m', inputs: {} },
      new AbortController().signal,
    );
    let end: unknown = NEVER;
    answered.then(
      (answer) => (end = answer),
      (error: Error) => (end = error.message),
    );
    return async () => {
      await settled();
      return end;
    };
  };
  /** Watched, and the list is there. */
  const begun = async () => {
    scripts.watch(heard);
    await settled();
    heard.mockClear();
  };
  return { scripts, page, load, onError, clock, frames, heard, studies, study, run, begun, outside };
}

test('nothing is loaded before the first watch, and no iframe before the first run', async () => {
  const { scripts, load, frames, begun, study, run, heard } = setup();
  expect([load.mock.calls.length, scripts.state]).toMatchObject([
    0,
    { status: 'loading', groups: [], scripts: [], sandbox: 'not started' },
  ]);
  await begun();
  scripts.watch(heard);
  expect([load.mock.calls.length, scripts.state.status, frames.opened.length]).toEqual([1, 'ready', 0]);
  expect(scripts.state).toMatchObject({
    scripts: [{ id: 'script:a' }, { id: 'script:b' }],
    missing: { text: 'no longer in your scripts' },
  });
  expect(scripts.state).toBe(scripts.state);
  run(study('script:a'));
  expect([frames.opened.length, scripts.state.sandbox]).toEqual([1, 'starting']);
  // The second one at once, and both for the sandbox.
  expect(heard).toHaveBeenCalledTimes(3);
});

test('the same versions after a reload: the same studies. One new version: only that one is another, and the old Worker was ended', async () => {
  const { scripts, page, begun, studies, study, run, frames } = setup();
  await begun();
  const before = studies();
  run(study('script:a'));
  run(study('script:b'));
  frames.opened[0]!.hello();
  scripts.reload();
  await settled();
  expect(studies().map((each, i) => each === before[i])).toEqual([true, true]);
  page.list = [newer(a), b];
  scripts.reload();
  await settled();
  expect(studies().map((each, i) => each === before[i])).toEqual([false, true]);
  expect(frames.opened[0]!.ended).toEqual([1]);
});

test('a new version whose source does not work has the program of before: another study, and its Worker stays', async () => {
  const { scripts, page, begun, study, run, frames } = setup();
  await begun();
  const old = study('script:a');
  run(old);
  frames.opened[0]!.hello();
  page.list = [{ ...a, version: 4, versionId: 'a4', source: 'let', runningSource: a.source! }, b];
  scripts.reload();
  await settled();
  expect([study('script:a') === old, frames.opened[0]!.ended]).toEqual([false, []]);
});

test('blocked: another study now, its Worker was ended, its next call says so without a run. The other script goes on', async () => {
  const { scripts, begun, study, run, frames, heard } = setup();
  await begun();
  const [oldA, oldB] = [study('script:a'), study('script:b')];
  const [endA, endB] = [run(oldA), run(oldB)];
  frames.opened[0]!.hello();
  heard.mockClear();
  scripts.update({ blocked: ['script:a'] });
  expect([study('script:a') === oldA, study('script:b') === oldB, frames.opened[0]!.ended]).toEqual([false, true, [1]]);
  expect(heard).toHaveBeenCalledTimes(1);
  expect([await endA(), await endB(), await run(study('script:a'))(), await run(oldA)()]).toEqual([
    'scripts: stopped',
    NEVER,
    BLOCKED,
    BLOCKED,
  ]);
  // The same again is no news.
  scripts.update({ blocked: ['script:a'] });
  expect(heard).toHaveBeenCalledTimes(1);
});

test('blocked while a chart still runs the version of before: that Worker was ended too', async () => {
  const { scripts, page, begun, study, run, frames } = setup();
  await begun();
  const old = study('script:a');
  page.list = [newer(a), b];
  scripts.reload();
  await settled();
  const end = run(old);
  frames.opened[0]!.hello();
  scripts.update({ blocked: 'all' });
  expect([frames.opened[0]!.ended, await end()]).toEqual([[1], 'scripts: stopped']);
});

test.each<[string, Partial<StoredScript>]>([
  ['a new version with the same program', { version: 4, versionId: 'a4', program: { ...a.program!, version: 4 } }],
  ['another text under the same versionId', { source: `${a.source} ` }],
])('%s: another study, and the Worker of the old one was ended', async (_, changes) => {
  const { scripts, page, begun, study, run, frames } = setup();
  await begun();
  const old = study('script:a');
  run(old);
  frames.opened[0]!.hello();
  page.list = [{ ...a, ...changes }, b];
  scripts.reload();
  await settled();
  expect([study('script:a') === old, frames.opened[0]!.ended]).toEqual([false, [1]]);
});

test('blocked again while it is gone from the list and a chart still shows it: its Worker was ended again', async () => {
  const { scripts, page, begun, study, run, frames } = setup();
  await begun();
  const old = study('script:a');
  scripts.update({ blocked: ['script:a'] });
  page.list = [b];
  scripts.reload();
  await settled();
  scripts.update({ blocked: [] });
  run(old);
  frames.opened[0]!.hello();
  scripts.update({ blocked: ['script:a'] });
  expect(frames.opened[0]!.ended).toEqual([1]);
});

test('the page changes its own lists later: only what it gives to update counts', async () => {
  const blocked: ScriptId[] = ['script:a'];
  const limits = { lag: 100 };
  const { scripts, begun, study, run } = setup({ blocked, limits });
  await begun();
  blocked.pop();
  limits.lag = 5000;
  scripts.update({ title: 'Other' });
  expect([await run(study('script:a'))(), study('script:a').lag]).toEqual([BLOCKED, 100]);
});

test('a listener ends another one: that one hears nothing any more', async () => {
  const { scripts, heard } = setup();
  let end = () => {};
  scripts.watch(() => end());
  end = scripts.watch(heard);
  await settled();
  expect(heard).toHaveBeenCalledOnce(); // at the start
});

test('blocked "all", and back: runs again', async () => {
  const { scripts, begun, study, run, frames, heard } = setup();
  await begun();
  scripts.update({ blocked: 'all' });
  expect([await run(study('script:a'))(), await run(study('script:b'))(), frames.opened.length]).toEqual([
    BLOCKED,
    BLOCKED,
    0,
  ]);
  scripts.update({ blocked: undefined });
  const end = run(study('script:a'));
  expect([await end(), frames.opened.length]).toEqual([NEVER, 1]);
  // Twice for the lists, once for the iframe.
  expect(heard).toHaveBeenCalledTimes(3);
});

test('the list comes without it while it runs: it goes on, and its answer arrives', async () => {
  const { scripts, page, begun, study, run, frames } = setup();
  await begun();
  const end = run(study('script:a'));
  const frame = frames.opened[0]!;
  frame.hello();
  const { says } = frame.started[0]!;
  says.ready();
  page.list = [b];
  scripts.reload();
  await settled();
  expect([study('script:a'), frame.ended]).toEqual([undefined, []]);
  says.begins(1);
  says.say({
    is: 'values',
    run: 1,
    values: valuesOf(5),
    warmup: 0,
    definition: JSON.stringify({ name: 'A', ...stored().program!.definition }),
  });
  expect(await end()).toMatchObject({ type: 'values' });
});

test('gone from the list and then blocked, also with "all": it stands in unfinished with the reason, and a call of its old study says so', async () => {
  const { scripts, page, begun, study, run } = setup({ title: 'Mine' });
  await begun();
  const old = study('script:a');
  page.list = [b];
  scripts.reload();
  await settled();
  expect(scripts.state.groups.at(-1)).toMatchObject({
    indicators: [],
    unfinished: [{ id: 'script:a', note: { text: 'no longer in your scripts' } }],
  });
  for (const blocked of [['script:a'], 'all'] as const) {
    scripts.update({ blocked });
    const note = { text: 'stopped by your broker' };
    expect(scripts.state.groups.at(-1)).toEqual({
      title: { text: 'Mine' },
      indicators: [],
      unfinished: [{ id: 'script:a', name: 'A', note }],
    });
    expect(await run(old)()).toEqual(BLOCKED);
  }
  page.list = [];
  scripts.reload();
  await settled();
  expect(scripts.state.groups.at(-1)!.unfinished!.map(({ id }) => id)).toEqual(['script:a', 'script:b']);
  scripts.update({ blocked: [] });
  expect(scripts.state.groups.at(-1)!.unfinished!.map(({ note }) => note.text)).toEqual(
    Array(2).fill('no longer in your scripts'),
  );
});

test('too slow, then a reload of the list: still stopped', async () => {
  const { scripts, clock, begun, study, run, frames } = setup();
  await begun();
  const end = run(study('script:a'));
  const frame = frames.opened[0]!;
  frame.hello();
  frame.started[0]!.says.ready();
  frame.started[0]!.says.begins(1);
  clock.advance(1000);
  frame.confirm(1);
  expect(await end()).toEqual(TOO_SLOW);
  scripts.reload();
  await settled();
  expect(await run(study('script:a'))()).toMatchObject({
    type: 'problem',
    problem: { text: 'stopped, too slow' },
    again: 'press',
  });
  expect(frame.started).toHaveLength(1);
});

test('limits.run 300 counts for the next run without another study, limits.lag gives other studies', async () => {
  const { scripts, clock, begun, study, run, frames, heard } = setup();
  await begun();
  const before = study('script:a');
  scripts.update({ limits: { run: 300 } });
  expect([study('script:a') === before, heard.mock.calls.length]).toEqual([true, 0]);
  run(before);
  const frame = frames.opened[0]!;
  frame.hello();
  frame.started[0]!.says.ready();
  frame.started[0]!.says.begins(1);
  clock.advance(299);
  expect(frame.ended).toEqual([]);
  clock.advance(1);
  expect(frame.ended).toEqual([1]);
  scripts.update({ limits: { lag: 200 } });
  expect([study('script:a') === before, study('script:a').lag]).toEqual([false, 200]);
});

test('a wrong option in update throws, and the old ones still count', async () => {
  const { scripts, begun, study, heard } = setup({ limits: { lag: 100 } });
  await begun();
  expect(() => scripts.update({ limits: { lag: 5000 }, blocked: 'all' })).toThrow('scripts: "limits.lag" has to');
  for (const change of [{ sandbox: '/x' }, { storage: { load: () => Promise.resolve([]) } }]) {
    expect(() => scripts.update(change as never)).toThrow('cannot be updated');
  }
  expect([study('script:a').lag, heard.mock.calls.length]).toEqual([100, 0]);
  scripts.update({ title: 'Other' });
  expect([study('script:a').lag, scripts.state.groups[0]!.title]).toEqual([100, { text: 'Other' }]);
});

test('onError throws, onScriptError throws, a listener throws: the rest goes on', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const fails = () => {
    throw new Error('page');
  };
  const onScriptError = vi.fn<() => void>(fails);
  const { scripts, begun, study, run, frames, heard, onError } = setup({ onScriptError });
  scripts.watch(fails);
  await begun();
  expect(onError.mock.calls.map(([error]) => String(error))).toContain(
    'ChartError: Module "scripts": a listener threw: page',
  );
  const end = run(study('script:a'));
  const frame = frames.opened[0]!;
  frame.hello();
  frame.started[0]!.says.ready();
  frame.started[0]!.says.problem(1, { text: 'no price', line: 2 });
  expect(await end()).toMatchObject({ type: 'problem' });
  expect(onScriptError.mock.calls).toMatchObject([
    [{ id: 'script:a', version: 3, line: 2, text: 'no price', symbol: 'ACME', interval: '1m' }],
  ]);
  onError.mockImplementation(fails);
  scripts.update({ title: 'Other' });
  expect([heard.mock.calls.length > 0, log.mock.calls.length > 0]).toEqual([true, true]);
  log.mockRestore();
});

test('pagehide in the middle of a first run: the next page asks nothing. A crash: it asks', async () => {
  for (const isCrash of [false, true]) {
    let note: string | null = null;
    const crashNote = { read: () => note, write: (next: string | null) => void (note = next) };
    const first = setup({ crashNote });
    await first.begun();
    first.run(first.study('script:a'));
    expect(note).toBe('["a3"]');
    if (!isCrash) {
      first.page.leave();
    }
    const next = setup({ crashNote });
    await next.begun();
    const asks = { type: 'problem', problem: { text: '{script} was running when the page closed. Start it again?' } };
    const end = await next.run(next.study('script:a'))();
    if (isCrash) {
      expect(end).toMatchObject(asks);
    } else {
      expect(end).toBe(NEVER);
    }
  }
});

test('another crashNote with update', async () => {
  const write = vi.fn<(note: string | null) => void>();
  const { scripts, begun, study, run } = setup();
  await begun();
  run(study('script:a'));
  scripts.update({ crashNote: { read: () => null, write } });
  expect(write.mock.calls).toEqual([['["a3"]']]);
});

test('destroy: no timer, no iframe, no listener, the signal of load has aborted, and nothing can be called', async () => {
  const { scripts, begun, study, run, clock, frames, page, load, heard } = setup();
  await begun();
  const old = study('script:a');
  const end = run(old);
  scripts.reload();
  const { state } = scripts;
  scripts.destroy();
  scripts.destroy();
  expect([
    await end(),
    clock.waiting,
    frames.opened[0]!.there,
    page.isWatched,
    load.mock.calls.at(-1)![0].aborted,
  ]).toEqual(['scripts: stopped', 0, false, false, true]);
  for (const call of [() => scripts.reload(), () => scripts.update({}), () => scripts.watch(heard)]) {
    expect(call).toThrow('scripts: used after destroy()');
  }
  expect(await run(old)()).toBe('scripts: used after destroy()');
  expect(scripts.state).toBe(state);
});

test('with destructured functions, and an end of watch that counts once', async () => {
  const { scripts, load, heard } = setup();
  const { watch, reload, update, destroy } = scripts;
  const [end] = [watch(heard), watch(heard)];
  await settled();
  heard.mockClear();
  end();
  end();
  update({ title: 'Other' });
  expect(heard).toHaveBeenCalledTimes(1);
  reload();
  expect(load).toHaveBeenCalledTimes(2);
  destroy();
});

const NEW = `import { script } from '@candlespan/scripts/sdk'
export default script({ name: 'Mine', inputs: {}, plots: { value: { type: 'columns' } }, start: () => () => ({ value: 1 }) })`;
const trial = { bars: barsOf(5), complete: false, symbol, interval: '1m' as const };

test('a script that is written here: its trial brings the definition, and its study is in the list once it is stored', async () => {
  const save = vi.fn<(script: StoredScript) => Promise<'done'>>(async () => 'done');
  const { scripts, begun, frames, studies, heard } = setup({
    storage: { load: async () => [a, b], save, onlyHere: true },
    unsent: null,
  });
  await begun();
  const id = scripts.create(NEW);
  expect([scripts.state.unsaved[id], scripts.state.onlyHere, heard.mock.calls.length]).toEqual([
    { source: NEW, basedOn: null },
    true,
    1,
  ]);
  // What a chart has from another device is no news of a script that was deleted.
  expect(scripts.state.missing).toEqual({ text: 'not in this browser, perhaps on another device' });
  const saved = scripts.save(id, trial);
  await vi.waitFor(() => expect(frames.opened).toHaveLength(1));
  frames.opened[0]!.hello();
  const { code, says } = frames.opened[0]!.started[0]!;
  expect(code).toContain("require('@candlespan/scripts/sdk')");
  says.ready();
  expect(says.orders).toMatchObject([{ inputs: null }]);
  says.begins(1);
  const definition = JSON.stringify({ name: 'Mine', inputs: {}, plots: { value: { type: 'columns' } } });
  says.say({ is: 'values', run: 1, values: valuesOf(5), definition });
  expect(await saved).toMatchObject({ type: 'saved', problems: [] });
  expect(studies().map((study) => study.name)).toEqual(['A', 'B', 'Mine']);
  expect(studies()[2]).toMatchObject({ id, pane: 'main', plots: { value: { type: 'columns' } } });
  expect(scripts.state.unsaved).toEqual({});
  scripts.destroy();
  expect(() => scripts.create(NEW)).toThrow('used after destroy()');
});

/** A new script is saved, and the sandbox says nothing yet. */
async function saving(limits: ScriptsOptions['limits'] = {}, count = 30) {
  const save = vi.fn<(script: StoredScript) => Promise<'done'>>(async () => 'done');
  const page = setup({ storage: { load: async () => [], save }, unsent: null, limits });
  await page.begun();
  const id = page.scripts.create(NEW);
  const saved = page.scripts.save(id, { ...trial, bars: barsOf(count) });
  return { ...page, id, saved };
}

test('a trial gets no more bars than the page allows, the newest', async () => {
  const { frames } = await saving({ bars: 5000 }, 5010);
  await vi.waitFor(() => expect(frames.opened).toHaveLength(1));
  frames.opened[0]!.hello();
  const { says } = frames.opened[0]!.started[0]!;
  says.ready();
  expect([...says.orders[0]!.columns[0]!]).toEqual(
    barsOf(5010)
      .slice(-5000)
      .map(({ time }) => time),
  );
});

test('blocked before it is tried, or while: it does not run, and the text is stored with the reason', async () => {
  for (const isTried of [false, true]) {
    const { scripts, frames, saved, id, onError } = await saving();
    if (isTried) {
      await vi.waitFor(() => expect(frames.opened).toHaveLength(1));
      frames.opened[0]!.hello();
    }
    scripts.update({ blocked: isTried ? 'all' : [id] });
    expect(await saved).toMatchObject({
      type: 'saved',
      script: { program: null },
      problems: [{ text: 'stopped by your broker' }],
    });
    expect([frames.opened.length, frames.opened[0]?.ended, onError.mock.calls]).toEqual(
      isTried ? [1, [1], []] : [0, undefined, []],
    );
  }
});

test('two scripts with one name: the younger one has a number in the menu and in its row, and gets the name back', async () => {
  const { scripts, page, begun, studies } = setup({}, [a, { ...b, name: 'A' }]);
  await begun();
  expect(studies().map(({ name }) => name)).toEqual(['A', 'A (2)']);
  page.list = [{ ...b, name: 'A' }];
  scripts.reload();
  await settled();
  expect(studies().map(({ name }) => name)).toEqual(['A']);
});

test('without `unsent` nobody can write', () => {
  const { scripts } = setup();
  for (const write of [
    () => scripts.create(NEW),
    () => scripts.write('script:a', NEW),
    () => scripts.save('script:a', trial),
  ]) {
    expect(write).toThrow('writing needs "unsent", and "save" in "storage"');
  }
});

test('the modules of one chart share their parts, those of another one have their own', () => {
  const { scripts } = setup();
  const [one, other] = [new AbortController(), new AbortController()];
  const add = () => {};
  scripts.inChart(one).add = add;
  expect([scripts.inChart(one).add, scripts.inChart(other).add]).toEqual([add, undefined]);
});

test('deleted: its rows say so, and "Undo" gives them the same study again', async () => {
  const storage = { load: async () => [a, b], save: async () => 'done' as const, remove: async () => 'done' as const };
  const { scripts, begun, studies } = setup({ storage, unsent: null });
  await begun();
  const [before] = studies();
  const removed = await scripts.remove(a.id);
  expect(studies().map(({ id }) => id)).toEqual([b.id]);
  expect(scripts.state.groups.flatMap(({ unfinished = [] }) => unfinished)).toEqual([
    { id: a.id, name: a.name, note: { text: 'no longer in your scripts' } },
  ]);
  if (removed.type === 'removed') {
    await removed.undo();
  }
  expect(studies().find(({ id }) => id === a.id)).toBe(before);
  expect(scripts.state.groups.flatMap(({ unfinished = [] }) => unfinished)).toEqual([]);
});

test('deleted in another tab: its row says so and nothing of it runs. In a list that has not arrived whole nothing counts as deleted', async () => {
  let list: ScriptList = [a, b];
  const { scripts, begun, studies } = setup({ storage: { load: async () => list } });
  await begun();
  const gone = () =>
    scripts.state.groups.flatMap(({ unfinished = [] }) => unfinished.map(({ id, note }) => [id, note.text]));
  const loaded = async (next: ScriptList) => {
    list = next;
    scripts.reload();
    await settled();
  };
  await loaded({ refused: { text: 'Half of them' }, scripts: [b] });
  expect(gone()).toEqual([]);
  await loaded([b, { ...a, version: 0 }]);
  expect(gone()).toEqual([]);
  await loaded([b]);
  expect([gone(), studies().map(({ id }) => id)]).toEqual([[[a.id, 'no longer in your scripts']], [b.id]]);
  await loaded([a, b]);
  expect([gone(), studies().length]).toEqual([[], 2]);
});

test('scripts that wait for a server: the state says which and why, and a function that throws holds up nothing', async () => {
  const waiting = vi.fn(() => ({ ids: [a.id], problem: null }));
  const storage = { load: async () => [a, b], save: async () => 'done' as const, waiting };
  const { scripts, begun, onError } = setup({ storage, unsent: null });
  await begun();
  expect(scripts.state.waiting).toEqual({ ids: [a.id], problem: null });
  waiting.mockReturnValue({ ids: [b.id], problem: 'Sign in' as never });
  scripts.reload();
  await vi.waitFor(() =>
    expect(scripts.state.waiting).toEqual({ ids: [b.id], problem: { text: 'The server did not answer' } }),
  );
  waiting.mockReturnValue({ ids: [], problem: null });
  scripts.reload();
  await settled();
  expect(scripts.state.waiting).toBeNull();
  expect(onError).not.toHaveBeenCalled();
  waiting.mockImplementation(() => {
    throw new Error('of the page');
  });
  scripts.reload();
  await settled();
  expect([scripts.state.waiting, scripts.state.scripts.length]).toEqual([null, 2]);
  expect(onError).toHaveBeenCalled();
});
