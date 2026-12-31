import { expect, test, vi } from 'vitest';
import type { InputValues } from '../../../src/definition.ts';
import { scriptEditor } from '../../../src/scripts/editor.ts';
import { EXAMPLE } from '../../../src/scripts/editor/example.ts';
import { listOf, SAMPLE } from '../../../src/scripts/editor/menus.ts';
import { SAMPLES } from '../../../src/scripts/editor/samples.ts';
import { EditorSession, type Outcome } from '../../../src/scripts/editor/session.ts';
import { sayStay } from '../../../src/scripts/editor/stays.ts';
import type {
  ScriptId,
  Scripts,
  ScriptsState,
  ScriptStorage,
  StoreAnswer,
  StoredScript,
  Trial,
  UnsavedText,
} from '../../../src/scripts/types.ts';
import { ScriptWriting } from '../../../src/scripts/writing.ts';
import { unsentIn } from '../../../src/storage/unsent.ts';
import { BrowserTabs } from '../../helpers/scripts/browser-tabs.ts';
import { RealRunner } from '../../helpers/scripts/real-runner.ts';
import { barsOf } from '../../helpers/scripts/runs-setup.ts';
import { stored as storedScript } from '../../helpers/scripts/stored.ts';
import { memoryStorage } from '../../helpers/storage/memory-storage.ts';
import { FakeClock } from '../../helpers/fake-clock.ts';

const symbol = { id: 'A1', name: 'ACME', tickSize: 0.01, timezone: 'UTC', intervals: [] };
const bars: Trial = { bars: barsOf(60), complete: false, symbol, interval: '1m' };

function setup({
  list = [] as StoredScript[],
  trial = bars as Trial | null,
  answer = 'done' as StoreAnswer,
  removal = 'done' as StoreAnswer,
  local = memoryStorage(),
  examples = SAMPLES,
  set = [] as InputValues[],
} = {}) {
  let scripts = [...list];
  let time = 1;
  const tabs = new BrowserTabs();
  const unsent = unsentIn<UnsavedText>('ann', () => local);
  const save = vi.fn<ScriptStorage['save']>(async () => answer);
  const writing = new ScriptWriting({
    clock: new FakeClock(),
    runner: new RealRunner(),
    time: () => time++,
    isBlocked: () => false,
    unsent,
    tabs: tabs.open(),
    storage: { load: async () => [], save, remove: async () => removal },
    storedOf: (id) => scripts.find((each) => each.id === id),
    put(script) {
      scripts = [...scripts.filter(({ id }) => id !== script.id), script];
      session.refresh();
    },
    drop(id) {
      scripts = scripts.filter((each) => each.id !== id);
      session.refresh();
    },
    reload() {},
    changed: () => session.refresh(),
    report: (error) => expect.unreachable(String(error)),
  });
  const added: ScriptId[] = [];
  /** What the field has got, each with its number. */
  const begun: [number, string][] = [];
  const session: EditorSession = new EditorSession({
    scripts: {
      get state() {
        return { status: 'ready', scripts, unsaved: writing.unsaved } as unknown as ScriptsState;
      },
      create: (source, isExample) => writing.create(source, isExample),
      write: (id, source, madeFrom) => writing.write(id, source, madeFrom),
      save: (id, trial) => writing.save(id, trial),
      remove: (id) => writing.remove(id),
    },
    examples,
    trial: () => trial,
    inChart: () => ({ add: (id) => void added.push(id), inputsOf: () => set }),
    changed: () => {},
    begins: () => void begun.push([session.textId, session.text]),
  });
  /** In another tab. */
  const gone = (id: ScriptId) => {
    scripts = scripts.filter((each) => each.id !== id);
    session.refresh();
  };
  return {
    session,
    writing,
    added,
    begun,
    save,
    gone,
    saved: (script: StoredScript) => (scripts = scripts.map((each) => (each.id === script.id ? script : each))),
  };
}

test('a new script begins with an example that works: one press saves it and puts it on the chart', async () => {
  const { session, begun, added } = setup();
  session.open();
  expect([begun, session.name, session.stored]).toEqual([[[1, EXAMPLE]], 'Trend', undefined]);
  await session.save();
  expect(session.outcome).toMatchObject({ type: 'saved', problems: [], script: { name: 'Trend', version: 1 } });
  expect([added, session.isUnsaved]).toEqual([[session.id], false]);
  // The field keeps its text and its undo.
  expect(begun).toHaveLength(1);
});

test('an example in which nothing was changed leaves nothing behind, and a changed one comes back', () => {
  const { session, writing } = setup();
  session.open();
  session.close();
  expect([writing.unsaved, session.id]).toEqual([{}, null]);
  session.open();
  session.write(session.textId, `${EXAMPLE}// mine`);
  const { id } = session;
  session.close();
  session.open();
  expect([session.id, session.text]).toEqual([id, `${EXAMPLE}// mine`]);
});

test('with a mistake the text is saved and not put on the chart, and the next change takes the reason away', async () => {
  const { session, added } = setup();
  session.open();
  session.write(session.textId, EXAMPLE.replace('quick(bar.close)', 'quick(bar.closed)'));
  await session.save();
  expect(session.outcome).toMatchObject({
    type: 'saved',
    problems: [{ line: 21, text: '{name}() needs a number, for example bar.close' }],
  });
  expect(added).toEqual([]);
  session.write(session.textId, EXAMPLE);
  expect(session.outcome).toBeNull();
  await session.save();
  expect([session.outcome, added]).toMatchObject([{ type: 'saved', problems: [] }, [session.id]]);
});

test('a text that comes late goes to its own script, and a late check to none', () => {
  const [one, two] = [
    storedScript({ id: 'script:one', source: 'one' }),
    storedScript({ id: 'script:two', source: 'two' }),
  ];
  const { session, writing } = setup({ list: [one, two] });
  session.open(one.id);
  const first = session.textId;
  session.open(two.id);
  session.write(first, 'one, changed');
  session.check(first, [{ line: 1, column: 1, text: 'wrong' }]);
  expect([session.text, session.checked]).toEqual(['two', []]);
  expect(writing.unsaved).toEqual({ [one.id]: { source: 'one, changed', basedOn: one.versionId } });
});

test('a script that works and was not changed is only put on the chart', async () => {
  const one = storedScript({ id: 'script:one' });
  const { session, added, save } = setup({ list: [one] });
  session.open(one.id);
  await session.save();
  expect([added, save.mock.calls, session.outcome?.type]).toEqual([[one.id], [], 'saved']);
});

test('saved in another tab: the new text is shown, unless something here is not saved', () => {
  const one = storedScript({ id: 'script:one', source: 'one' });
  const { session, saved, begun } = setup({ list: [one] });
  session.open(one.id);
  saved({ ...one, versionId: 'b', source: 'from there' });
  session.refresh();
  expect(begun.at(-1)).toEqual([2, 'from there']);
  session.write(session.textId, 'mine');
  saved({ ...one, versionId: 'c', source: 'from there again' });
  session.refresh();
  expect([begun.length, session.text]).toEqual([2, 'mine']);
});

test('somebody else has saved it: the text stays, and goes on as a script of its own', async () => {
  const one = storedScript({ id: 'script:one', source: 'one' });
  const { session, writing } = setup({ list: [one], answer: { newer: { ...one, versionId: 'b' } } });
  session.open(one.id);
  session.write(session.textId, EXAMPLE);
  await session.save();
  expect([session.outcome?.type, session.text]).toEqual(['newer', EXAMPLE]);
  session.keepAsCopy();
  expect([session.id === one.id, session.text, session.outcome]).toEqual([false, EXAMPLE, null]);
  expect(writing.unsaved).toEqual({ [session.id!]: { source: EXAMPLE, basedOn: null } });
});

test('somebody else has saved it: their version is opened, and "Undo" brings back the text of here', async () => {
  const one = storedScript({ id: 'script:one', source: 'one' });
  const theirs = { ...one, versionId: 'b', source: 'theirs' };
  const { session, writing } = setup({ list: [one], answer: { newer: theirs } });
  session.open(one.id);
  session.write(session.textId, EXAMPLE);
  await session.save();
  session.openTheirs();
  expect([session.text, session.outcome, session.aside !== null, writing.unsaved]).toEqual(['theirs', null, true, {}]);
  session.undoTheirs();
  expect([session.text, session.aside, writing.unsaved]).toEqual([
    EXAMPLE,
    null,
    { [one.id]: { source: EXAMPLE, basedOn: one.versionId } },
  ]);

  // Over a text that was typed since then nothing is written.
  session.openTheirs();
  session.write(session.textId, 'theirs, more');
  session.undoTheirs();
  expect([session.id === one.id, session.text]).toEqual([false, EXAMPLE]);
  expect(writing.unsaved).toEqual({
    [one.id]: { source: 'theirs, more', basedOn: 'b' },
    [session.id!]: { source: EXAMPLE, basedOn: null },
  });
});

test('somebody else has saved it and deleted it since then: there is nothing to open, and the text stays', async () => {
  const one = storedScript({ id: 'script:one', source: 'one' });
  const theirs = { ...one, versionId: 'b', source: 'theirs' };
  const { session, writing, gone } = setup({ list: [one], answer: { newer: theirs } });
  session.open(one.id);
  session.write(session.textId, EXAMPLE);
  await session.save();
  gone(one.id);
  session.openTheirs();
  expect([session.text, session.aside]).toEqual([EXAMPLE, null]);
  expect(writing.unsaved).toEqual({ [one.id]: { source: EXAMPLE, basedOn: one.versionId } });
});

test('a script of the broker is opened as a copy, which leaves nothing behind if it was only read', () => {
  const theirs = storedScript({ id: 'script:theirs', source: 'theirs', author: 'ACME Broker' });
  const { session, writing } = setup({ list: [theirs] });
  session.open(theirs.id);
  expect([session.id === theirs.id, session.text, session.copiedFrom, session.stored]).toEqual([
    false,
    'theirs',
    'ACME Broker',
    undefined,
  ]);
  session.open();
  expect([session.copiedFrom, Object.values(writing.unsaved).map(({ source }) => source)]).toEqual([null, [EXAMPLE]]);
  session.open(theirs.id);
  session.write(session.textId, 'theirs, mine');
  session.close();
  expect(Object.values(writing.unsaved)).toEqual([{ source: 'theirs, mine', basedOn: null }]);
});

test('the newest text of a script of the broker has an error: the copy has the text that runs', () => {
  const theirs = storedScript({ id: 'script:theirs', source: 'newer', runningSource: 'runs', author: 'ACME Broker' });
  const { session, writing } = setup({ list: [theirs] });
  session.open(theirs.id);
  expect(session.text).toBe('runs');
  session.close();
  expect(writing.unsaved).toEqual({});
});

test('without prices nothing is saved, and the text stays', async () => {
  const { session, save } = setup({ trial: null });
  session.open();
  await session.save();
  expect([session.outcome, save.mock.calls, session.isUnsaved]).toEqual([{ type: 'no bars' }, [], true]);
});

test('another script is open when an answer comes: it is not told about it', async () => {
  const one = storedScript({ id: 'script:one', source: 'one' });
  const { session, added } = setup({ list: [one] });
  session.open();
  session.write(session.textId, `${EXAMPLE}\n`);
  const { id } = session;
  const saving = session.save();
  session.open(one.id);
  await saving;
  expect([session.outcome, added]).toEqual([null, [id]]);
});

test('a change that comes after the text of another tab is shown: it does not get the version of that tab as its base', async () => {
  const one = storedScript({ id: 'script:one', source: 'one' });
  const { session, writing, saved, save } = setup({ list: [one] });
  session.open(one.id);
  const first = session.textId;
  saved({ ...one, versionId: 'b', source: 'from there' });
  session.refresh();
  session.write(first, 'one, typed too late');
  expect([writing.unsaved, session.text]).toEqual([{}, 'from there']);
  await session.save(first);
  expect([save.mock.calls, session.outcome]).toEqual([[], null]);
});

test('a late change of a script that is not open any more keeps the version that it was made from', async () => {
  const [one, two] = [
    storedScript({ id: 'script:one', source: 'one' }),
    storedScript({ id: 'script:two', source: 'two' }),
  ];
  const { session, writing, saved, save } = setup({ list: [one, two] });
  session.open(one.id);
  const first = session.textId;
  session.open(two.id);
  saved({ ...one, versionId: 'b', source: 'from there' });
  session.refresh();
  session.write(first, 'one, typed');
  expect(writing.unsaved).toEqual({ [one.id]: { source: 'one, typed', basedOn: one.versionId } });
  expect(await writing.save(one.id, bars)).toMatchObject({ type: 'newer', script: { versionId: 'b' } });
  expect(save).not.toHaveBeenCalled();
});

test('the same text saved in another tab: what is typed next is made from that version', () => {
  const one = storedScript({ id: 'script:one', source: 'one' });
  const { session, writing, saved } = setup({ list: [one] });
  session.open(one.id);
  saved({ ...one, versionId: 'b' });
  session.refresh();
  session.write(session.textId, 'one, typed');
  expect(writing.unsaved).toEqual({ [one.id]: { source: 'one, typed', basedOn: 'b' } });
});

test('a late press saves the script that it was meant for, and not the one that is open', async () => {
  const two = storedScript({ id: 'script:two', source: 'two' });
  const { session, writing, save, added } = setup({ list: [two] });
  session.open();
  const [first, id] = [session.textId, session.id!];
  session.write(first, `${EXAMPLE}// mine`);
  session.open(two.id);
  session.write(session.textId, 'two, not ready');
  await session.save(first);
  expect(save.mock.calls).toMatchObject([[{ id, source: `${EXAMPLE}// mine` }]]);
  expect([session.outcome, Object.keys(writing.unsaved), added]).toEqual([null, [two.id], [id]]);
});

test('another name: it stands in the text, and a script that was saved is saved with it', async () => {
  const one = storedScript({ id: 'script:one', source: EXAMPLE, name: 'Trend' });
  const { session, save, writing } = setup({ list: [one] });
  session.open(one.id);
  expect([session.canRename, session.rename('')]).toEqual([true, false]);
  expect(session.rename('Slope')).toBe(true);
  await vi.waitFor(() => expect(session.outcome?.type).toBe('saved'));
  expect(save.mock.calls).toMatchObject([
    [{ id: one.id, name: 'Slope', source: EXAMPLE.replace("'Trend'", "'Slope'") }],
  ]);
  // Next to a text that is not ready nothing is saved.
  session.write(session.textId, `${session.text}// not ready`);
  session.rename('Pace');
  expect([save.mock.calls.length, writing.unsaved[one.id]!.source]).toEqual([
    1,
    `${EXAMPLE.replace("'Trend'", "'Pace'")}// not ready`,
  ]);
});

test('a run has found another name than we read: it is no name to change here', () => {
  const one = storedScript({ id: 'script:one', name: 'Made of two parts' });
  const { session } = setup({ list: [one] });
  session.open(one.id);
  expect([session.canRename, session.rename('B')]).toEqual([false, false]);
});

test('deleted at once, and "Undo" brings the same version back with the text that was not saved', async () => {
  const one = storedScript({ id: 'script:one', source: 'one' });
  const { session, writing, save } = setup({ list: [one] });
  session.open(one.id);
  const first = session.textId;
  session.write(first, 'one, not ready');
  await session.remove();
  expect([session.deleted, session.id === one.id, session.text]).toMatchObject([{ id: one.id }, false, EXAMPLE]);
  session.write(first, 'one, typed too late');
  expect(Object.keys(writing.unsaved)).toEqual([session.id]);
  await session.undoRemove();
  expect([session.id, session.text, session.deleted, session.stored?.versionId]).toEqual([
    one.id,
    'one, not ready',
    null,
    one.versionId,
  ]);
  expect(save.mock.calls).toEqual([[{ ...one, basedOn: null }]]);
  expect(writing.unsaved).toEqual({ [one.id]: { source: 'one, not ready', basedOn: one.versionId } });
});

test('one that was never saved is deleted without the storage, and comes back too', async () => {
  const { session, save } = setup();
  session.open();
  const { id } = session;
  session.write(session.textId, 'mine');
  await session.remove();
  expect(session.id).not.toBe(id);
  await session.undoRemove();
  expect([session.id, session.text, save.mock.calls]).toEqual([id, 'mine', []]);
});

test('it cannot be deleted: it stays open, with the reason', async () => {
  const one = storedScript({ id: 'script:one', source: 'one' });
  const problem = { text: 'Not today' };
  const { session } = setup({ list: [one], removal: { refused: problem } });
  session.open(one.id);
  await session.remove();
  expect([session.id, session.outcome, session.deleted]).toEqual([
    one.id,
    { type: 'not deleted', why: { type: 'failed', problem } },
    null,
  ]);
});

test('deleted in another tab: the text stays here, is asked about with the next save, and can go on as a copy', async () => {
  const one = storedScript({ id: 'script:one', source: EXAMPLE });
  const { session, writing, gone } = setup({ list: [one], answer: { newer: null } });
  session.open(one.id);
  gone(one.id);
  expect(writing.unsaved).toEqual({ [one.id]: { source: EXAMPLE, basedOn: one.versionId } });
  await session.save();
  expect(session.outcome).toEqual({ type: 'newer', script: null });
  session.keepAsCopy();
  expect(writing.unsaved).toEqual({ [session.id!]: { source: EXAMPLE, basedOn: null } });
});

test('an example is picked whose text a script had before it was changed: the example is shown, and the change is kept', () => {
  const one = storedScript({ id: 'script:one', source: EXAMPLE });
  const { session, writing } = setup({ list: [one] });
  session.open(one.id);
  session.write(session.textId, `${EXAMPLE}// mine`);
  session.openText(EXAMPLE);
  expect([session.id === one.id, session.text]).toEqual([false, EXAMPLE]);
  expect(writing.unsaved[one.id]?.source).toBe(`${EXAMPLE}// mine`);
});

test('a file has the text that a script had before it was changed: the text of the file is shown', () => {
  const [one, two] = [
    storedScript({ id: 'script:one', source: 'one' }),
    storedScript({ id: 'script:two', source: 'two' }),
  ];
  const { session } = setup({ list: [one, two] });
  session.open(one.id);
  session.write(session.textId, 'one, not ready');
  session.open(two.id);
  session.openText('one', true);
  expect([session.text, session.isForeign]).toEqual(['one', true]);
});

test('a text from a file is a new script that is not saved, or the one that has it already', () => {
  const one = storedScript({ id: 'script:one', source: 'one' });
  const { session, writing, save } = setup({ list: [one] });
  session.openText('one');
  expect([session.id, writing.unsaved]).toEqual([one.id, {}]);
  session.openText('from a file');
  expect(writing.unsaved).toEqual({ [session.id!]: { source: 'from a file', basedOn: null } });
  expect(save).not.toHaveBeenCalled();
});

const fileWith = (...names: string[]) => ({
  scripts: names.map((name) => ({ name, source: EXAMPLE.replace('Trend', name) })),
  left: [],
});

test('several scripts are imported while the untouched example is open: the editor stays at it', async () => {
  const { session, begun } = setup();
  session.open();
  const importing = session.import(fileWith('Slope', 'Pace'));
  await importing.start();
  expect([importing.done, session.name, begun.length]).toEqual([2, 'Trend', 1]);
});

test('the storage refuses what is imported: the example stays open, and what is typed into it is kept', async () => {
  const { session, writing } = setup({ answer: { refused: { text: 'You have too many scripts' } } });
  session.open();
  await session.import(fileWith('Slope', 'Pace')).start();
  session.write(session.textId, `${EXAMPLE}// mine`);
  expect(writing.unsaved).toEqual({ [session.id!]: { source: `${EXAMPLE}// mine`, basedOn: null } });
});

test('"New" while a script of a file is on its way: the example, and not that script', async () => {
  const one = storedScript({ id: 'script:one', source: 'one' });
  const { session } = setup({ list: [one] });
  session.open(one.id);
  const importing = session.import(fileWith('Slope'));
  const all = importing.start();
  importing.stop();
  session.open();
  expect(session.name).toBe('Trend');
  await all;
  expect([importing.done, session.name]).toEqual([1, 'Trend']);
});

test('after an import "New" still goes on with a new script that is not saved, also with one of the file', async () => {
  const one = storedScript({ id: 'script:one', source: 'one' });
  const { session } = setup({ list: [one] });
  const file = fileWith('Slope');
  session.openText(file.scripts[0]!.source);
  const { id } = session;
  session.open(one.id);
  await session.import(file).start();
  session.open();
  expect(session.id).toBe(id);
});

test('an older text is restored as the newest version, and what was not saved is a version before it', async () => {
  const one = storedScript({ id: 'script:one', source: EXAMPLE });
  const { session, save, writing } = setup({ list: [one] });
  session.open(one.id);
  session.write(session.textId, `${EXAMPLE}// mine`);
  const older = EXAMPLE.replace('Trend', 'Older');
  expect(await session.restore(older)).toBe(true);
  await vi.waitFor(() => expect(session.isUnsaved).toBe(false));
  expect(save.mock.calls.map(([script]) => [script.version, script.source])).toEqual([
    [one.version + 1, `${EXAMPLE}// mine`],
    [one.version + 2, older],
  ]);
  expect([session.text, session.name, writing.unsaved]).toEqual([older, 'Older', {}]);
});

test('nothing is restored over a text that could not be saved', async () => {
  const one = storedScript({ id: 'script:one', source: EXAMPLE });
  const { session, writing } = setup({ list: [one], answer: { refused: { text: 'Full' } } });
  session.open(one.id);
  session.write(session.textId, `${EXAMPLE}// mine`);
  expect(await session.restore('older')).toBe(false);
  expect([session.text, writing.unsaved[one.id]?.source]).toEqual([`${EXAMPLE}// mine`, `${EXAMPLE}// mine`]);
  expect(session.outcome).toMatchObject({ type: 'failed', problem: { text: 'Full' } });
});

test('back to the version that the charts still show: its text is the newest version, and the one with the error stays as one too', async () => {
  const { session, save } = setup();
  session.open();
  await session.save();
  session.write(session.textId, 'broken');
  await session.save();
  expect(session.stored).toMatchObject({ version: 2, source: 'broken', runningSource: EXAMPLE });
  session.write(session.textId, 'broken, more');
  await session.goBack();
  await vi.waitFor(() => expect(session.isUnsaved).toBe(false));
  expect(save.mock.calls.map(([{ source }]) => source)).toEqual([EXAMPLE, 'broken', 'broken, more', EXAMPLE]);
  expect([session.text, session.stored!.runningSource]).toEqual([EXAMPLE, undefined]);
  await session.goBack();
  expect(save).toHaveBeenCalledTimes(4);
});

const filled = (text: string, values: Readonly<Record<string, unknown>> = {}) =>
  text.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name]));

test('another default: it is said of what the trader has set on this chart, and of nothing else', async () => {
  const { session } = setup({ set: [{ fast: 12, slow: 50 }, { fast: 12 }, { slowColor: '#ffffff' }] });
  session.open();
  await session.save();
  expect(session.outcome).toMatchObject({ stays: [] });
  session.write(session.textId, EXAMPLE.replace('default: 10', 'default: 9').replace('default: 40', 'default: 50'));
  await session.save();
  const { stays } = session.outcome as Extract<Outcome, { type: 'saved' }>;
  expect(stays!.map((each) => sayStay(each, filled, 'en'))).toEqual(['On this chart Fast stays at 12']);
});

test('an option without a label is said as it is, whatever its name', () => {
  const options = ['a', 'constructor'];
  const input = { type: 'choice', label: 'Kind', options, labels: { a: 'A' }, default: 'a' } as const;
  expect(sayStay({ input, value: 'constructor' }, filled, 'en')).toBe('On this chart Kind stays at constructor');
});

/** A text of a stored script and one of a new script were left by a page that has ended. `begin` runs before they arrive. */
async function afterEnd(begin: (session: EditorSession) => void) {
  const one = storedScript({ id: 'script:one', source: 'one' });
  const local = memoryStorage();
  const { session } = setup({ list: [one], local });
  session.open(one.id);
  session.write(session.textId, 'one, more');
  session.open();
  session.write(session.textId, 'new, more');
  const next = setup({ list: [one], local });
  begin(next.session);
  next.writing.takeOver();
  await vi.waitFor(() => expect(next.writing.unsaved[one.id]).toBeDefined());
  return { ...next, id: session.id };
}

test('a text of a page that has ended arrives a moment after the list: the field gets it', async () => {
  const { session, begun } = await afterEnd((session) => session.open('script:one'));
  expect([session.text, begun]).toEqual([
    'one, more',
    [
      [1, 'one'],
      [2, 'one, more'],
    ],
  ]);
});

test('a new script of a page that has ended takes the place of the example, but not of one that the trader has picked', async () => {
  const { session, writing, id } = await afterEnd((session) => session.open());
  expect([session.id, session.text, Object.keys(writing.unsaved)]).toEqual([id, 'new, more', ['script:one', id]]);
  const picked = await afterEnd((session) => session.openText(EXAMPLE));
  expect(picked.session.text).toBe(EXAMPLE);
});

test('texts of the page to begin with: a new script has the first, the list the others, and untouched they are no loss', () => {
  const [first, second] = ["name: 'First'", "name: 'Second'"];
  const { session, writing } = setup({ examples: [first, second] });
  session.open();
  expect(session.text).toBe(first);
  const { items } = listOf(
    (text) => text,
    session,
    { status: 'ready', scripts: [], unsaved: writing.unsaved } as unknown as ScriptsState,
    [first, second],
  );
  expect(
    items.filter(({ key }) => key.startsWith(SAMPLE)).map(({ key, label, heading }) => [key, label, heading]),
  ).toEqual([['sample 1', 'Second', 'Examples']]);
  session.openText(second);
  expect(Object.values(writing.unsaved).map(({ source }) => source)).toEqual([second]);
  session.close();
  expect(writing.unsaved).toEqual({});
  for (const examples of [[], [' '], 'text', [1]]) {
    expect(() =>
      scriptEditor({ scripts: { inChart: () => ({}) } as unknown as Scripts, examples: examples as string[] }),
    ).toThrow('"examples" must be a list of texts');
  }
});

test('a new script is saved while it is deleted, and the answer to the delete is lost: the text can still be changed', async () => {
  const problem = { text: 'No answer. Is there a connection?' };
  const { session, writing, gone } = setup({ removal: { refused: problem } });
  session.open();
  const { id } = session;
  const saving = session.save();
  await session.remove();
  await saving;
  expect(session.outcome).toEqual({ type: 'not deleted', why: { type: 'failed', problem } });
  // The next list says that it was deleted all the same.
  const { versionId } = session.stored!;
  gone(id!);
  session.write(session.textId, 'mine');
  expect(writing.unsaved).toEqual({ [id!]: { source: 'mine', basedOn: versionId } });
});

test('the answer to the first save is lost: what was stored then can be opened before a list has it', async () => {
  const { session, save, writing } = setup();
  save.mockImplementationOnce(async (script) => ({ newer: { ...script, versionId: 'a', source: 'one' } }));
  session.open();
  session.write(session.textId, 'one, more');
  await session.save();
  session.openTheirs();
  expect([session.text, session.aside?.source, writing.unsaved]).toEqual(['one', 'one, more', {}]);
});
