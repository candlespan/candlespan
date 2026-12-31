import { describe, expect, test, vi } from 'vitest';
import { checkedScript } from '../../../src/scripts/stored.ts';
import { ScriptWriting, type WritingAround } from '../../../src/scripts/writing.ts';
import type {
  EarlierText,
  SaveResult,
  ScriptId,
  ScriptStorage,
  StoreAnswer,
  StoredScript,
  Trial,
} from '../../../src/scripts/types.ts';
import { BrowserTabs } from '../../helpers/scripts/browser-tabs.ts';
import { RealRunner } from '../../helpers/scripts/real-runner.ts';
import { barsOf } from '../../helpers/scripts/runs-setup.ts';
import { stored as storedScript } from '../../helpers/scripts/stored.ts';
import { FakeClock } from '../../helpers/fake-clock.ts';

const symbol = { id: 'A1', name: 'ACME', tickSize: 0.01, timezone: 'UTC', intervals: [] };
const trial: Trial = { bars: barsOf(5), complete: false, symbol, interval: '1m' };

const sourceOf = ({
  name = "'Trend'",
  line = "color: 'line'",
  rule = 'average(bar.close)',
} = {}) => `import { script, ema, type ScriptBar } from '@candlespan/scripts/sdk'

export default script({
  name: ${name},
  inputs: { length: { type: 'integer', label: 'Length', default: 2, min: 1 }, line: { type: 'color', label: 'Line', default: '#3b82f6' } },
  plots: { value: { type: 'line', ${line} } },
  start({ length }) {
    const average = ema(length)
    return (bar: ScriptBar) => ({ value: ${rule} })
  },
})
`;

function setup({
  answer = 'done' as unknown,
  list = [] as StoredScript[],
  ...changes
}: Partial<WritingAround> & { answer?: unknown; list?: StoredScript[] } = {}) {
  const clock = new FakeClock();
  const runner = new RealRunner();
  const errors: string[] = [];
  const scripts = new Map(list.map((each) => [each.id, each]));
  const save = vi.fn<ScriptStorage['save']>(async () => {
    if (answer instanceof Error) {
      throw answer;
    }
    return answer as StoreAnswer;
  });
  const around = {
    clock,
    runner,
    time: () => 36 ** 3,
    isBlocked: () => false,
    unsent: null,
    tabs: new BrowserTabs().open(),
    storage: { load: async () => [], save },
    storedOf: (id: ScriptId) => scripts.get(id),
    put: vi.fn<WritingAround['put']>((script) => void scripts.set(script.id, script)),
    drop: vi.fn<WritingAround['drop']>((id) => void scripts.delete(id)),
    reload: vi.fn<() => void>(),
    changed: vi.fn<() => void>(),
    report: (error: unknown) => void errors.push((error as Error).message),
    ...changes,
  };
  const writing = new ScriptWriting(around);
  return { writing, runner, clock, errors, save, around, scripts };
}
const problemsOf = (result: SaveResult) => (result.type === 'saved' ? result.problems : result);

test('a new script: it is tried with its own defaults, stored with source and program, and the text is no longer unsaved', async () => {
  const { writing, runner, save, around } = setup();
  const id = writing.create(sourceOf());
  expect(id).toMatch(/^script:1000[\w-]{16}$/);
  expect(writing.unsaved).toEqual({ [id]: { source: sourceOf(), basedOn: null } });
  const result = await writing.save(id, trial);
  expect(result).toMatchObject({
    type: 'saved',
    problems: [],
    script: { id, version: 1, basedOn: null, name: 'Trend', source: sourceOf() },
  });
  const [[script]] = save.mock.calls as [[StoredScript]];
  expect(script.program).toMatchObject({
    format: 1,
    version: 1,
    definition: { pane: 'main', inputs: { length: { default: 2 } }, plots: { value: { type: 'line', color: 'line' } } },
  });
  expect(script.program!.code).not.toContain(': ScriptBar');
  expect(vi.mocked(around.put).mock.calls).toEqual([[script]]);
  expect(writing.unsaved).toEqual({});
  expect(runner.requests).toMatchObject([{ id, version: 1, isTrial: true, bars: trial.bars, symbol }]);
});

test('the next version is based on the one before, and has another versionId', async () => {
  const { writing, save } = setup();
  const id = writing.create(sourceOf());
  await writing.save(id, trial);
  writing.write(id, sourceOf({ name: "'Slope'" }));
  await writing.save(id, trial);
  const [[first], [second]] = save.mock.calls as [[StoredScript], [StoredScript]];
  expect(second).toMatchObject({ version: 2, basedOn: first.versionId, name: 'Slope', program: { version: 2 } });
  expect(second.versionId).not.toBe(first.versionId);
});

describe('a text that does not work is stored, and says why', () => {
  test.each<[string, string, object]>([
    [
      'a syntax error',
      'const a = {',
      { text: '{problem}', values: { problem: 'Unexpected token, expected ","' }, line: 1, column: 12 },
    ],
    [
      'an error of a run',
      sourceOf({ rule: 'average(bar.closed as never)' }),
      { text: '{name}() needs a number, for example bar.close', values: { name: 'ema' }, line: 9 },
    ],
    ['nothing exported', 'const a = 1', { text: 'export default script({ … }) is missing', line: null }],
    ['another import', `import 'fs'\n${sourceOf()}`, { text: 'a script cannot import anything else', line: 1 }],
    [
      'a color that is none',
      sourceOf({ line: "color: 'length'" }),
      { text: '{problem}', values: { problem: 'plot "value" needs a color input, "length" is none' } },
    ],
    ['no name', sourceOf({ name: "''" }), { values: { problem: 'needs an id and a name' } }],
    // Each of them ends a line or turns it around, or makes two names look the same.
    ...['// \u202e b', '// \u2028 b', '// \u2029 b', '// \r b', 'const a\u200db = 1'].map(
      (line): [string, string, object] => [
        `a hidden sign: ${JSON.stringify(line)}`,
        `// a\r\n${line}\n${sourceOf()}`,
        { text: 'has a hidden sign, so something else could run than what is shown', line: 2 },
      ],
    ),
    [
      'a name that no list can show',
      sourceOf({ name: "'\\t\\u202e'" }),
      { values: { problem: 'needs an id and a name' } },
    ],
    [
      'a name that no list can show, and a syntax error',
      `${sourceOf({ name: "'\\t'" })}const a = {`,
      { text: '{problem}' },
    ],
  ])('%s', async (_, source, problem) => {
    const { writing, save } = setup();
    const id = writing.create(source);
    expect(problemsOf(await writing.save(id, trial))).toMatchObject([problem]);
    expect(save.mock.calls).toMatchObject([[{ id, version: 1, source, program: null }]]);
    expect(checkedScript(save.mock.calls[0]![0])).toHaveProperty('script');
  });

  test('one that worked before keeps its program and the text of it, also after a second mistake', async () => {
    const before = storedScript({ source: 'the text that worked' });
    const { writing, save } = setup({ list: [before] });
    for (const source of ['const a = {', 'const b = {']) {
      writing.write(before.id, source);
      await writing.save(before.id, trial);
    }
    expect(save.mock.calls.at(-1)![0]).toMatchObject({
      version: 5,
      name: 'Two averages',
      source: 'const b = {',
      program: before.program,
      runningSource: 'the text that worked',
    });
  });
});

test('a blocked script does not run', async () => {
  const { writing, runner } = setup({ isBlocked: () => true });
  expect(problemsOf(await writing.save(writing.create(sourceOf()), trial))).toMatchObject([
    { text: 'stopped by your broker' },
  ]);
  expect(runner.requests).toEqual([]);
});

test('without the sandbox the text is still stored', async () => {
  const noSandbox = setup({ runner: { run: () => Promise.reject(new Error('died')), stop() {} } });
  expect(problemsOf(await noSandbox.writing.save(noSandbox.writing.create(sourceOf()), trial))).toMatchObject([
    { text: 'scripts are not available' },
  ]);
  expect(noSandbox.save).toHaveBeenCalledTimes(1);
});

test('a text that is too large is not stored, so the version that worked stays', async () => {
  const before = storedScript({ source: 'the text that worked' });
  const { writing, save } = setup({ list: [before] });
  writing.write(before.id, `//${'a'.repeat(200_000)}`);
  expect(await writing.save(before.id, trial)).toEqual({
    type: 'failed',
    problem: { text: 'larger than {size}', values: { size: '200 kB' } },
  });
  expect([save.mock.calls, Object.keys(writing.unsaved)]).toEqual([[], [before.id]]);
});

describe('not saved: the text stays', () => {
  const newer = storedScript({ version: 9, versionId: 'v9' });
  test.each<[string, unknown, object, string[]]>([
    ['somebody else has saved it', { newer }, { type: 'newer', script: newer }, []],
    ['refused', { refused: { text: 'Too many' } }, { type: 'failed', problem: { text: 'Too many' } }, []],
    [
      'a throw',
      new Error('500'),
      { type: 'failed', problem: { text: 'The server did not answer' } },
      ['"save" failed: 500'],
    ],
    [
      'another answer',
      'ok',
      { type: 'failed', problem: { text: 'The server did not answer' } },
      ['"save" failed: it answered neither "done" nor why not'],
    ],
    [
      'refused without a text',
      { refused: 'Sign in' },
      { type: 'failed', problem: { text: 'The server did not answer' } },
      ['"save" failed: it answered neither "done" nor why not'],
    ],
  ])('%s', async (_, answer, result, told) => {
    const { writing, errors, around } = setup({ answer });
    const id = writing.create(sourceOf());
    expect(await writing.save(id, trial)).toEqual(result);
    expect(writing.unsaved[id]!.source).toBe(sourceOf());
    expect(errors).toEqual(told);
    expect(around.put).not.toHaveBeenCalled();
  });

  test('no answer within 60 s', async () => {
    const { writing, clock } = setup({ answer: new Promise(() => {}) });
    const saved = writing.save(writing.create(sourceOf()), trial);
    await vi.waitFor(() => expect(clock.waiting).toBe(1));
    clock.advance(60_000);
    expect(await saved).toMatchObject({ type: 'failed', problem: { text: 'The server did not answer' } });
  });

  test('the list has a newer version than the text was made from: nothing is stored over it', async () => {
    const before = storedScript();
    const { writing, scripts, save } = setup({ list: [before] });
    writing.write(before.id, 'mine');
    scripts.set(before.id, newer);
    writing.write(before.id, 'mine too');
    expect(await writing.save(before.id, trial)).toEqual({ type: 'newer', script: newer });
    expect(save).not.toHaveBeenCalled();
  });
});

test('a text that was made from nothing is not one of the version that is stored now', async () => {
  const theirs = storedScript();
  const { writing, save } = setup({ list: [theirs] });
  // As "Undo" does after the trader has looked at the other version.
  writing.write(theirs.id, 'mine', null);
  expect(writing.unsaved).toEqual({ [theirs.id]: { source: 'mine', basedOn: null } });
  expect(await writing.save(theirs.id, trial)).toEqual({ type: 'newer', script: theirs });
  expect(save).not.toHaveBeenCalled();
});

test('what is discarded or written anew right after the press does not change what the text of the press was made from', async () => {
  for (const next of [[null], [null, 'made from theirs']]) {
    const theirs = storedScript();
    const { writing, save } = setup({ list: [theirs] });
    writing.write(theirs.id, 'mine', null);
    const saving = writing.save(theirs.id, trial);
    for (const source of next) {
      writing.write(theirs.id, source);
    }
    expect(await saving).toEqual({ type: 'newer', script: theirs });
    expect(save).not.toHaveBeenCalled();
  }
});

test('an answer got lost: the next press finds its own text there, and that is saved', async () => {
  const before = storedScript({ id: 'script:one', source: 'before' });
  const mine = { ...before, versionId: 'mine', version: before.version + 1, source: sourceOf() };
  const late = setup({ list: [before], answer: { newer: mine } });
  late.writing.write(before.id, sourceOf());
  expect(await late.writing.save(before.id, trial)).toEqual({ type: 'saved', script: mine, problems: [] });
  expect(late.writing.unsaved).toEqual({});
  // The list was faster than the press.
  const listed = setup({ list: [before] });
  listed.writing.write(before.id, sourceOf());
  listed.scripts.set(before.id, mine);
  expect(await listed.writing.save(before.id, trial)).toMatchObject({
    type: 'saved',
    script: { basedOn: 'mine', version: mine.version + 1 },
  });
});

test('an answer got lost, and the list has the text by now: what is typed on is made from that version', async () => {
  const { writing, scripts } = setup();
  const id = writing.create('mine');
  const stored = storedScript({ id, source: 'mine' });
  scripts.set(id, stored);
  writing.write(id, sourceOf());
  expect(writing.unsaved).toEqual({ [id]: { source: sourceOf(), basedOn: stored.versionId } });
  expect(await writing.save(id, trial)).toMatchObject({ type: 'saved', script: { basedOn: stored.versionId } });
});

test('typing goes on while it is saved: the newer text stays, and is based on what was stored', async () => {
  const { writing, save } = setup();
  const id = writing.create(sourceOf());
  const saved = writing.save(id, trial);
  writing.write(id, 'typed meanwhile');
  await saved;
  const [[script]] = save.mock.calls as [[StoredScript]];
  expect(script.source).toBe(sourceOf());
  expect(writing.unsaved).toEqual({ [id]: { source: 'typed meanwhile', basedOn: script.versionId } });
});

describe('a list comes before the answer to a save', () => {
  const before = storedScript({ source: 'a' });
  test.each<[string, (saved: StoredScript) => StoredScript | null, number]>([
    ['it was deleted somewhere else: the list is asked for again', () => null, 1],
    ['somebody has saved over it: the list is asked for again', (saved) => ({ ...saved, versionId: 'theirs' }), 1],
    ['it has this save: that is enough', (saved) => saved, 0],
    ['it is older than this save: that is enough', () => before, 0],
  ])('%s', async (_, listed, times) => {
    const { writing, save, scripts, around } = setup({ list: [before] });
    save.mockImplementationOnce(async (script) => {
      const now = listed(script);
      if (now) {
        scripts.set(before.id, now);
      } else {
        scripts.delete(before.id);
      }
      writing.listed();
      return 'done';
    });
    writing.write(before.id, sourceOf());
    expect((await writing.save(before.id, trial)).type).toBe('saved');
    expect(around.reload).toHaveBeenCalledTimes(times);
  });

  test('a new script has come in one list and was gone in the next: the list is asked for again', async () => {
    const { writing, save, scripts, around } = setup();
    // As the page does it.
    vi.mocked(around.put).mockImplementation((script) => {
      scripts.set(script.id, script);
      writing.listed();
    });
    const id = writing.create(sourceOf());
    save.mockImplementationOnce(async (script) => {
      scripts.set(id, script);
      writing.listed();
      scripts.delete(id);
      writing.listed();
      return 'done';
    });
    expect((await writing.save(id, trial)).type).toBe('saved');
    expect(around.reload).toHaveBeenCalledTimes(1);
    // Nothing of that is left for the next one.
    scripts.delete(id);
    writing.write(id, sourceOf({ name: "'Other'" }), 'deleted');
    save.mockImplementationOnce(async () => 'done');
    await writing.save(id, trial);
    expect(around.reload).toHaveBeenCalledTimes(1);
  });

  test('it does not have the new script yet: that is enough', async () => {
    const { writing, save, around } = setup();
    save.mockImplementationOnce(async () => {
      writing.listed();
      return 'done';
    });
    await writing.save(writing.create(sourceOf()), trial);
    expect(around.reload).not.toHaveBeenCalled();
  });

  test('it has a newer version than the answer: that one stays', async () => {
    const { writing, save, scripts, around } = setup({ list: [before] });
    const [second, third] = ['second', 'third'].map((versionId) => ({ ...before, versionId, source: versionId }));
    save.mockImplementationOnce(async () => {
      scripts.set(before.id, third!);
      return { newer: second! };
    });
    writing.write(before.id, sourceOf());
    expect((await writing.save(before.id, trial)).type).toBe('newer');
    expect([scripts.get(before.id), vi.mocked(around.reload).mock.calls.length]).toEqual([third, 1]);
  });
});

describe('back to the text of before while the next one is saved', () => {
  const before = storedScript({ source: 'a' });

  test('it stays, as a text of its own over what is stored then', async () => {
    const { writing, scripts } = setup({ list: [before] });
    writing.write(before.id, sourceOf());
    const saved = writing.save(before.id, trial);
    writing.write(before.id, 'a');
    await saved;
    expect(scripts.get(before.id)!.source).toBe(sourceOf());
    expect(writing.unsaved).toEqual({ [before.id]: { source: 'a', basedOn: scripts.get(before.id)!.versionId } });
  });

  test('that one is not stored: then nothing is unsaved', async () => {
    const { writing } = setup({ list: [before], answer: { refused: { text: 'Too many' } } });
    writing.write(before.id, sourceOf());
    const saved = writing.save(before.id, trial);
    writing.write(before.id, 'a');
    await saved;
    expect(writing.unsaved).toEqual({});
  });
});

test('two saves of one script wait for each other', async () => {
  const { writing, save } = setup();
  const id = writing.create(sourceOf());
  await Promise.all([writing.save(id, trial), writing.save(id, trial)]);
  const [[first], [second]] = save.mock.calls as [[StoredScript], [StoredScript]];
  expect([second.version, second.basedOn]).toEqual([2, first.versionId]);
});

test('another text is saved while the first save is on its way: it is made from what that has stored', async () => {
  const { writing, save } = setup();
  const id = writing.create('first');
  const first = writing.save(id, trial);
  writing.write(id, 'second');
  expect((await Promise.all([first, writing.save(id, trial)])).map(({ type }) => type)).toEqual(['saved', 'saved']);
  const [[one], [two]] = save.mock.calls as [[StoredScript], [StoredScript]];
  expect([one.source, two.source, two.basedOn]).toEqual(['first', 'second', one.versionId]);
  expect(writing.unsaved).toEqual({});
});

test('three saves in a row, and the second one is not stored: the third is made from what the first one has stored', async () => {
  const { writing, save } = setup();
  const id = writing.create('first');
  save.mockResolvedValueOnce('done').mockRejectedValueOnce(new Error('no answer'));
  const saved = ['second', 'third'].reduce(
    (all, text) => (writing.write(id, text), [...all, writing.save(id, trial)]),
    [writing.save(id, trial)],
  );
  expect((await Promise.all(saved)).map(({ type }) => type)).toEqual(['saved', 'failed', 'saved']);
  const [[one], , [three]] = save.mock.calls as [[StoredScript], unknown, [StoredScript]];
  expect(three).toMatchObject({ source: 'third', basedOn: one.versionId });
  expect(writing.unsaved).toEqual({});
});

test('three saves in a row, and somebody else has saved after the first one: neither of the others takes the place of that text', async () => {
  const before = storedScript();
  const { writing, save } = setup({ list: [before] });
  const theirs = storedScript({ versionId: 'theirs', version: 5, source: 'theirs' });
  save.mockResolvedValueOnce('done').mockResolvedValueOnce({ newer: theirs });
  const saved = ['first', 'second', 'third'].map((text) => {
    writing.write(before.id, text);
    return writing.save(before.id, trial);
  });
  expect((await Promise.all(saved)).map(({ type }) => type)).toEqual(['saved', 'newer', 'newer']);
  expect(save).toHaveBeenCalledTimes(2);
});

describe('somebody else has saved it, and the list brings that after the press', () => {
  const before = storedScript({ source: 'a' });
  const theirs = storedScript({ versionId: 'theirs', version: 9, source: 'theirs' });

  test('a script without another text is not saved over it', async () => {
    const { writing, save, scripts } = setup({ list: [before] });
    const saved = writing.save(before.id, trial);
    scripts.set(before.id, theirs);
    expect(await saved).toEqual({ type: 'newer', script: theirs });
    expect(save).not.toHaveBeenCalled();
  });

  test('three saves in a row, and it comes with the second one: the third is not saved over it either', async () => {
    const { writing, save, scripts } = setup({ list: [before] });
    save.mockResolvedValueOnce('done').mockImplementationOnce(async () => {
      scripts.set(before.id, theirs);
      return { newer: theirs };
    });
    const saved = ['first', 'second', 'third'].map((text) => {
      writing.write(before.id, text);
      return writing.save(before.id, trial);
    });
    expect((await Promise.all(saved)).map(({ type }) => type)).toEqual(['saved', 'newer', 'newer']);
    expect(save).toHaveBeenCalledTimes(2);
    expect(writing.unsaved[before.id]!.source).toBe('third');
  });

  test('it is not deleted, right away or after a save that waits', async () => {
    const remove = vi.fn<NonNullable<ScriptStorage['remove']>>(async () => 'done');
    const { writing, save, scripts, around } = setup({ list: [before] });
    Object.assign(around.storage, { remove });
    const removed = writing.remove(before.id);
    scripts.set(before.id, theirs);
    expect(await removed).toEqual({ type: 'newer', script: theirs });

    scripts.set(before.id, before);
    save.mockImplementationOnce(async () => {
      scripts.set(before.id, theirs);
      return { newer: theirs };
    });
    writing.write(before.id, 'mine');
    const both = await Promise.all([writing.save(before.id, trial), writing.remove(before.id)]);
    expect(both.map(({ type }) => type)).toEqual(['newer', 'newer']);
    expect([remove.mock.calls, writing.unsaved[before.id]!.source]).toEqual([[], 'mine']);
    // Seen now.
    expect((await writing.remove(before.id)).type).toBe('removed');
    expect(remove.mock.calls).toEqual([[before.id, 'theirs']]);
  });
});

test('a text is saved while its script is deleted: it is a new one, made from nothing', async () => {
  const before = storedScript({ source: 'a' });
  const { writing, save, around } = setup({ list: [before] });
  Object.assign(around.storage, { remove: async () => 'done' });
  writing.write(before.id, 'ab');
  const removed = writing.remove(before.id);
  const saved = writing.save(before.id, trial);
  expect([(await removed).type, (await saved).type]).toEqual(['removed', 'saved']);
  expect(save.mock.calls[0]![0]).toMatchObject({ source: 'ab', basedOn: null });
});

test('a stored script without another text is saved once more, made from itself', async () => {
  const before = storedScript({ source: 'a' });
  const { writing, save } = setup({ list: [before] });
  expect(await writing.save(before.id, trial)).toMatchObject({ type: 'saved' });
  expect(save.mock.calls[0]![0]).toMatchObject({ source: 'a', basedOn: before.versionId });
  await expect(writing.save('script:nobody', trial)).rejects.toThrow('there is no text');
});

test('the stored text again is no text that is not saved, and null goes back to it', () => {
  const before = storedScript({ source: 'a' });
  const { writing, around } = setup({ list: [before] });
  writing.write(before.id, 'a');
  expect([writing.unsaved, vi.mocked(around.changed).mock.calls.length]).toEqual([{}, 1]);
  writing.write(before.id, 'ab');
  writing.write(before.id, 'a');
  expect(writing.unsaved).toEqual({});
  writing.write(before.id, 'ab');
  writing.write(before.id, null);
  expect(writing.unsaved).toEqual({});
});

test('a script of somebody else, and one that nobody knows', () => {
  const { writing } = setup({ list: [storedScript({ author: 'ACME Broker' })] });
  expect(() => writing.write('script:4f1c', 'a')).toThrow('"script:4f1c" belongs to ACME Broker');
  expect(() => writing.write('script:x', 'a')).toThrow('there is no "script:x"');
});

test('after a sign out nothing is stored', async () => {
  const { writing, save } = setup();
  const saved = writing.save(writing.create(sourceOf()), trial);
  writing.destroy();
  await expect(saved).rejects.toThrow('used after destroy()');
  expect(save).not.toHaveBeenCalled();
});

describe('deleting', () => {
  const before = storedScript({ source: 'a' });
  const withRemove = (remove: ScriptStorage['remove'], save: ScriptStorage['save'] = async () => 'done') => ({
    load: async () => [],
    save,
    remove,
  });

  test('it waits for a save that is on its way, and deletes what that has stored', async () => {
    const remove = vi.fn<NonNullable<ScriptStorage['remove']>>(async () => 'done');
    const { writing, scripts } = setup({ list: [before], storage: withRemove(remove) });
    writing.write(before.id, sourceOf());
    const [saved, removed] = await Promise.all([writing.save(before.id, trial), writing.remove(before.id)]);
    expect(saved.type === 'saved' && remove.mock.calls).toEqual([
      [before.id, saved.type === 'saved' && saved.script.versionId],
    ]);
    expect([removed.type, scripts.size]).toEqual(['removed', 0]);
  });

  test('a sign out right after the press: nothing is deleted, and "Undo" brings nothing back', async () => {
    const remove = vi.fn<NonNullable<ScriptStorage['remove']>>(async () => 'done');
    const save = vi.fn<ScriptStorage['save']>(async () => 'done');
    const early = setup({ list: [before], storage: withRemove(remove) });
    const removing = early.writing.remove(before.id);
    // Its turn has come, and what a delete does is being loaded.
    await Promise.resolve();
    early.writing.destroy();
    await expect(removing).rejects.toThrow('used after destroy()');
    expect(remove).not.toHaveBeenCalled();

    const late = setup({ list: [before], storage: withRemove(remove, save) });
    const removed = await late.writing.remove(before.id);
    const back = removed.type === 'removed' && removed.undo();
    await Promise.resolve();
    late.writing.destroy();
    await expect(back).rejects.toThrow('used after destroy()');
    expect(save).not.toHaveBeenCalled();
  });

  test('a sign out right after the press keeps a text that was never saved, and "Undo" brings none back', async () => {
    const early = setup().writing;
    const id = early.create('mine');
    const removing = early.remove(id);
    early.destroy();
    await expect(removing).rejects.toThrow('used after destroy()');
    expect(early.unsaved[id]?.source).toBe('mine');

    const late = setup().writing;
    const removed = await late.remove(late.create('mine'));
    const back = removed.type === 'removed' && removed.undo();
    late.destroy();
    await expect(back).rejects.toThrow('used after destroy()');
    expect(late.unsaved).toEqual({});
  });

  test('gone already: deleted. Another version there: nothing is, and the list is asked for again', async () => {
    const gone = setup({ list: [before], storage: withRemove(async () => ({ newer: null })) });
    expect((await gone.writing.remove(before.id)).type).toBe('removed');
    const newer = { ...before, versionId: 'v9' };
    const other = setup({ list: [before], storage: withRemove(async () => ({ newer })) });
    expect(await other.writing.remove(before.id)).toEqual({ type: 'newer', script: newer });
    expect([other.around.drop, other.around.reload].map((each) => vi.mocked(each).mock.calls.length)).toEqual([0, 1]);
  });

  test('the answer to "Undo" was lost: the same version is there, so it is back', async () => {
    const { writing, scripts } = setup({
      list: [before],
      storage: withRemove(
        async () => 'done',
        async (script) => ({ newer: script }),
      ),
    });
    const removed = await writing.remove(before.id);
    expect(removed.type === 'removed' && (await removed.undo())).toEqual({ type: 'back' });
    expect(scripts.get(before.id)!.versionId).toBe(before.versionId);
  });

  test('not without a function for it, not of somebody else, and not one that nobody knows', async () => {
    const theirs = storedScript({ id: 'script:theirs', author: 'ACME Broker' });
    const { writing } = setup({ list: [before, theirs] });
    await expect(writing.remove(before.id)).rejects.toThrow('has no "remove"');
    await expect(writing.remove(theirs.id)).rejects.toThrow('belongs to ACME Broker');
    await expect(writing.remove('script:x')).rejects.toThrow('there is no "script:x"');
  });
});

test('older texts: the request ends with the sign out, and when the caller wants them no more', async () => {
  const one = storedScript({ id: 'script:one' });
  const ends: [string, (writing: ScriptWriting, caller: AbortController) => void][] = [
    ['scripts: used after destroy()', (writing) => writing.destroy()],
    ['closed', (_, caller) => caller.abort(new Error('closed'))],
  ];
  for (const [why, end] of ends) {
    const asked: AbortSignal[] = [];
    let answer = (_: readonly EarlierText[]) => {};
    const earlier: ScriptStorage['earlier'] = (_, signal) => {
      asked.push(signal);
      return new Promise((resolve) => (answer = resolve));
    };
    const storage = { load: async () => [], save: async () => 'done' as const, earlier };
    const { writing } = setup({ list: [one], storage });
    const caller = new AbortController();
    const texts = writing.earlier(one.id, caller.signal);
    expect(asked.map(({ aborted }) => aborted)).toEqual([false]);
    end(writing, caller);
    expect(asked.map(({ aborted, reason }) => [aborted, (reason as Error).message])).toEqual([[true, why]]);
    // A storage that does not listen to the signal.
    answer([]);
    await expect(texts).rejects.toThrow(why);
  }
  const earlier = vi.fn<NonNullable<ScriptStorage['earlier']>>(async () => []);
  const { writing } = setup({ list: [one], storage: { load: async () => [], save: async () => 'done', earlier } });
  await expect(writing.earlier(one.id, AbortSignal.abort(new Error('closed')))).rejects.toThrow('closed');
  expect(earlier).not.toHaveBeenCalled();
  // After an answer nothing of the request stays behind.
  await writing.earlier(one.id, new AbortController().signal);
  expect(earlier.mock.calls[0]![1].aborted).toBe(true);
});

test('older texts: the newest first, without the one of now, and only what has the right shape', async () => {
  const one = storedScript({ id: 'script:one', source: 'now' });
  const { signal } = new AbortController();
  const answers: unknown[] = [
    [
      { version: 1, at: 1, source: 'a' },
      { version: 3, at: 3, source: 'now' },
      { version: 2, at: 2, source: 'now', more: 1 },
    ],
    [
      { version: 1, at: 1, source: 'now' },
      { version: 2, at: 2, source: 'b' },
      { version: 3, at: 3, source: 'now' },
    ],
    [{ version: 1, at: Number.NaN, source: 'a' }],
    [{ version: 1, at: 1.79e18, source: 'a' }],
    null,
  ];
  const storage = {
    load: async () => [],
    save: async () => 'done' as const,
    earlier: async () => answers.shift() as EarlierText[],
  };
  const { writing } = setup({ list: [one], storage });
  expect(await writing.earlier(one.id, signal)).toEqual([{ version: 1, at: 1, source: 'a' }]);
  expect((await writing.earlier(one.id, signal)).map(({ version }) => version)).toEqual([2, 1]);
  for (const _ of answers.slice()) {
    await expect(writing.earlier(one.id, signal)).rejects.toThrow('no list of texts');
  }
  await expect(setup().writing.earlier(one.id, signal)).rejects.toThrow('"earlier"');
});
