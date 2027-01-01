import { expect, test, vi } from 'vitest';
import type { ScriptId, ScriptStorage, StoredScript, Trial, UnsavedText } from '../../../src/scripts/types.ts';
import { ScriptWriting } from '../../../src/scripts/writing.ts';
import { unsentIn } from '../../../src/storage/unsent.ts';
import { BrowserTabs } from '../../helpers/scripts/browser-tabs.ts';
import { RealRunner } from '../../helpers/scripts/real-runner.ts';
import { barsOf } from '../../helpers/scripts/runs-setup.ts';
import { stored } from '../../helpers/scripts/stored.ts';
import { memoryStorage } from '../../helpers/storage/memory-storage.ts';
import { FakeClock } from '../../helpers/fake-clock.ts';

const settled = () => new Promise((resolve) => setTimeout(resolve));
const one = stored({ id: 'script:one', source: 'one' });
const symbol = { id: 'A1', name: 'ACME', tickSize: 0.01, timezone: 'UTC', intervals: [] };
const trial: Trial = { bars: barsOf(5), complete: false, symbol, interval: '1m' };

/** A browser, in which pages of one trader open and end. */
function browser({ list = [] as StoredScript[], room = Infinity } = {}) {
  const local = memoryStorage(room);
  const tabs = new BrowserTabs();
  const unsent = unsentIn<UnsavedText>('ann', () => local);
  let ids = 0;
  /** It has not looked yet for what others have left. */
  const begin = () => {
    const [errors, clock, own] = [[] as string[], new FakeClock(), tabs.open()];
    const changed = vi.fn<() => void>();
    const save = vi.fn<ScriptStorage['save']>(async () => 'done');
    const writing = new ScriptWriting({
      clock,
      runner: new RealRunner(),
      time: () => ++ids,
      isBlocked: () => false,
      unsent,
      tabs: own,
      changed,
      storage: { load: async () => [], save, remove: async () => 'done' },
      storedOf: (id) => list.find((each) => each.id === id),
      put: (script) => void (list = [...list.filter(({ id }) => id !== script.id), script]),
      drop: (id) => void (list = list.filter((each) => each.id !== id)),
      reload() {},
      report: (error) => void errors.push((error as Error).message),
    });
    writing.takeOver();
    return { writing, errors, clock, changed, save, crash: () => tabs.end(own.tab) };
  };
  const page = async () => {
    const begun = begin();
    await settled();
    return begun;
  };
  const texts = () => Object.values(unsent.read()) as UnsavedText[];
  return { local, unsent, tabs, begin, page, texts, setList: (now: StoredScript[]) => (list = now) };
}

test('a text that is not saved is there on the next page, and goes when it is saved or taken back', async () => {
  const { page, texts, tabs } = browser({ list: [one] });
  const first = await page();
  const id = first.writing.create('new');
  first.writing.write(id, 'new, more');
  first.writing.write(one.id, 'one, more');
  first.crash();
  const next = await page();
  expect(next.writing.unsaved).toEqual({
    [id]: { source: 'new, more', basedOn: null },
    [one.id]: { source: 'one, more', basedOn: one.versionId },
  });
  expect([texts().length, next.changed.mock.calls.length, next.writing.keepsUnsaved]).toEqual([2, 1, true]);
  next.writing.write(one.id, 'one');
  await next.writing.remove(id);
  expect([texts(), next.writing.unsaved, tabs.held.size, next.errors]).toEqual([[], {}, 0, []]);
});

test('a slash in the id of a script belongs to the id', async () => {
  const desk = stored({ id: 'script:desk/one/a', source: 'one' });
  const { page, texts } = browser({ list: [desk] });
  const first = await page();
  first.writing.write(desk.id, 'one, more');
  first.crash();
  const next = await page();
  const text = { source: 'one, more', basedOn: desk.versionId };
  expect([next.writing.unsaved, texts()]).toEqual([{ [desk.id]: text }, [text]]);
});

test('the text of a tab that is still open stays there', async () => {
  const { page } = browser();
  const open = await page();
  const id = open.writing.create('of the other tab');
  const next = await page();
  expect(next.writing.unsaved).toEqual({});
  // It was closed a moment ago, and the browser had still counted it.
  open.crash();
  next.clock.advance(1000);
  await settled();
  expect(next.writing.unsaved[id]?.source).toBe('of the other tab');
});

test('a text that begins while another tab looks for what others have left stays in its own', async () => {
  for (const moments of [0, 1, 2, 3, 4]) {
    const { page, begin, texts } = browser();
    const open = await page();
    const next = begin();
    for (let i = 0; i < moments; i++) {
      await null;
    }
    open.writing.create('of the other tab');
    await settled();
    expect([moments, next.writing.unsaved, texts().length]).toEqual([moments, {}, 1]);
  }
});

test('an example that nobody has changed is not kept, and a changed one is', async () => {
  const { page, texts, tabs } = browser();
  const { writing } = await page();
  const id = writing.create('example', true);
  expect([texts(), tabs.held.size]).toEqual([[], 0]);
  writing.write(id, 'example, mine');
  expect([texts().length, tabs.held.size]).toEqual([1, 1]);
  writing.write(id, 'example');
  expect([texts(), tabs.held.size, writing.unsaved[id]?.source]).toEqual([[], 0, 'example']);
});

test('once it is saved, the text of the example is a change like another', async () => {
  const { page, texts } = browser();
  const { writing } = await page();
  const id = writing.create('let a', true);
  writing.write(id, 'let b');
  const saved = writing.save(id, trial);
  writing.write(id, 'let a'); // while it is saved
  expect(await saved).toMatchObject({ type: 'saved' });
  expect(texts()).toMatchObject([{ source: 'let a' }]);
  writing.write(id, 'let c');
  writing.write(id, 'let a');
  expect(texts()).toMatchObject([{ source: 'let a' }]);
});

test('two tabs had a text of one script: the second one is a script of its own', async () => {
  const { page, texts } = browser({ list: [one] });
  const tabs = [await page(), await page(), await page()];
  tabs.forEach(({ writing }, i) => writing.write(one.id, ['mine', 'other', 'mine'][i]!));
  for (const { crash } of tabs) {
    crash();
  }
  const { writing } = await page();
  expect(Object.values(writing.unsaved)).toEqual([
    { source: 'mine', basedOn: one.versionId },
    { source: 'other', basedOn: null },
  ]);
  expect(texts()).toHaveLength(2);
});

test('the save went through, and the page ended before it knew: nothing is left of the text', async () => {
  const { page, texts, setList } = browser({ list: [one] });
  const first = await page();
  first.writing.write(one.id, 'one, more');
  first.crash();
  const next = await page();
  setList([{ ...one, versionId: 'v2', source: 'one, more' }]);
  next.writing.listed();
  expect([next.writing.unsaved, texts()]).toEqual([{}, []]);
});

test('the first save arrived, the page ended before it knew, and another device has saved since: nothing is stored over it', async () => {
  const { page, setList } = browser();
  const first = await page();
  const id = first.writing.create('first');
  first.writing.write(id, 'first, more');
  first.crash();
  const theirs = stored({ id, version: 2, versionId: 'v2', source: 'of the other device' });
  setList([theirs]);
  const { writing, save } = await page();
  expect(await writing.save(id, trial)).toEqual({ type: 'newer', script: theirs });
  expect(save).not.toHaveBeenCalled();
  expect(writing.unsaved).toEqual({ [id]: { source: 'first, more', basedOn: null } });
  // As a copy it can be stored.
  const copy = writing.create('first, more');
  expect(await writing.save(copy, trial)).toMatchObject({ type: 'saved', script: { id: copy, basedOn: null } });
});

test('after a sign out the texts stay for the next sign-in, and a look that is on its way takes nothing', async () => {
  const { page, begin, tabs } = browser();
  const first = await page();
  const id = first.writing.create('mine');
  first.writing.destroy();
  expect(tabs.held.size).toBe(0);
  const second = begin();
  second.writing.destroy();
  await settled();
  expect([second.writing.unsaved, second.clock.waiting]).toEqual([{}, 0]);
  const third = await page();
  expect(third.writing.unsaved[id]?.source).toBe('mine');
});

test('an entry that cannot be read is reported once, stays, and holds up no other', async () => {
  const { page, unsent, local } = browser();
  local.setItem('candlespan/ann/unsent/script/gone/script:broken', '{');
  unsent.write('gone/script:odd', { source: 1 } as unknown as UnsavedText);
  unsent.write('gone/script:good', { source: 'good', basedOn: null });
  const { writing, errors, clock } = await page();
  clock.advance(1000);
  await settled();
  expect(writing.unsaved).toEqual({ 'script:good': { source: 'good', basedOn: null } });
  expect(errors.sort()).toEqual(['broken', 'odd'].map((id) => `a text in "unsent" cannot be read: gone/script:${id}`));
  expect(Object.keys(unsent.read())).toHaveLength(3);
});

test('no room: said once, the text is there until the page ends, and is kept as soon as there is room', async () => {
  const { page, local, texts } = browser();
  const { writing, errors } = await page();
  const id = writing.create('small');
  local.room = 200;
  writing.write(id, 'x'.repeat(300));
  writing.write(id, 'x'.repeat(301));
  expect([writing.keepsUnsaved, errors]).toEqual([
    false,
    ['a text that is not saved could not be kept in "unsent": The quota has been exceeded'],
  ]);
  expect([writing.unsaved[id]?.source.length, texts()]).toEqual([301, [{ source: 'small', basedOn: null }]]);
  local.room = Infinity;
  writing.write(id, 'x'.repeat(302));
  expect([writing.keepsUnsaved, texts()[0]?.source.length]).toEqual([true, 302]);
});

test.each([
  ['one tab', ['gone']],
  ['two tabs with the same text', ['gone', 'gone too']],
])(
  'no room for a second copy of what was left by %s: it stays until there is room, and then is there once',
  async (_, left) => {
    const { page, local, unsent, texts } = browser();
    const text = { source: 'x'.repeat(300), basedOn: null };
    for (const tab of left) {
      unsent.write(`${tab}/script:a`, text);
    }
    local.room = 400 * left.length;
    const full = await page();
    full.clock.advance(1000);
    await settled();
    expect(full.writing.unsaved).toEqual({ 'script:a': text });
    expect([texts(), full.writing.keepsUnsaved, full.errors.length]).toEqual([left.map(() => text), false, 1]);
    full.crash();
    // The next page finds room with its second look.
    const next = await page();
    local.room = Infinity;
    next.clock.advance(1000);
    await settled();
    expect([next.writing.unsaved, next.writing.keepsUnsaved]).toEqual([{ 'script:a': text }, true]);
    expect(texts()).toEqual([text]);
    // With the text, and when it is kept.
    expect(next.changed).toHaveBeenCalledTimes(2);
  },
);

test.each(['removed', 'changed'])(
  'what was recovered without room and then was %s does not come back, also when two tabs have left it',
  async (what) => {
    const { page, local, unsent, texts } = browser();
    const sources = ['x', 'y'].map((letter) => letter.repeat(300));
    for (const [i, source] of sources.entries()) {
      unsent.write(`gone${i}/script:a`, { source, basedOn: null });
    }
    local.room = 800;
    const full = await page();
    full.clock.advance(1000);
    await settled();
    const ids = Object.keys(full.writing.unsaved) as ScriptId[];
    // Each one once, also after the second look, and nothing is gone from the browser.
    expect([ids.length, texts().length]).toEqual([2, 2]);
    if (what === 'changed') {
      local.room = Infinity;
    }
    for (const id of ids) {
      if (what === 'removed') {
        await full.writing.remove(id);
      } else {
        full.writing.write(id, `of ${full.writing.unsaved[id]!.source[0]}`);
      }
    }
    full.crash();
    const left = Object.values((await page()).writing.unsaved).map(({ source }) => source);
    expect(left.sort()).toEqual(what === 'removed' ? [] : ['of x', 'of y']);
  },
);

test('each trader has their own', () => {
  const local = memoryStorage();
  const [ann, bob] = [unsentIn('ann', () => local), unsentIn('ann/unsent', () => local)];
  const text = { source: 'x', basedOn: null };
  ann.write('t/script:a', text);
  bob.write('t/script:b', text);
  expect([ann.read(), bob.read()]).toEqual([{ 't/script:a': text }, { 't/script:b': text }]);
  ann.write('t/script:a', null);
  expect([ann.read(), local.length]).toEqual([{}, 1]);
});

test('a store that throws while it is read is reported, and writing goes on', async () => {
  const [errors, tabs] = [[] as string[], new BrowserTabs().open()];
  const unsent = {
    read: () => {
      throw new Error('closed');
    },
    write: vi.fn<(key: string, entry: UnsavedText | null) => void>(),
  };
  const writing = new ScriptWriting({
    clock: new FakeClock(),
    runner: new RealRunner(),
    time: () => 1,
    isBlocked: () => false,
    unsent,
    tabs,
    storage: { load: async () => [], save: async () => 'done' },
    storedOf: () => undefined,
    put() {},
    drop() {},
    reload() {},
    changed() {},
    report: (error) => void errors.push((error as Error).message),
  });
  writing.takeOver();
  await settled();
  const id: ScriptId = writing.create('x');
  expect([errors, unsent.write.mock.calls]).toEqual([
    ['"unsent" could not be read: closed'],
    [[`${tabs.tab}/${id}`, { source: 'x', basedOn: null }]],
  ]);
});
