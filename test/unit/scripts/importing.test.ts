import { expect, test, vi } from 'vitest';
import { Importing } from '../../../src/scripts/editor/importing.ts';
import type {
  RemoveResult,
  SaveResult,
  ScriptId,
  Scripts,
  ScriptsState,
  StoredScript,
  Trial,
} from '../../../src/scripts/types.ts';
import { stored } from '../../helpers/scripts/stored.ts';

const found = (...sources: string[]) => ({ scripts: sources.map((source) => ({ name: source, source })), left: [] });

function setup(
  sources: string[],
  { answers = [] as string[], trial = {} as Trial | null, list = [] as StoredScript[] } = {},
) {
  const unsaved = new Map<ScriptId, string>();
  const state = { scripts: list, unsaved: {} as Record<string, unknown> };
  const save = vi.fn<Scripts['save']>(async (id) => {
    const source = unsaved.get(id)!;
    if (answers.includes(source)) return { type: 'failed', problem: { text: `no to ${source}` } };
    unsaved.delete(id);
    const script = stored({ id, source, versionId: `${source}1` });
    state.scripts = [...state.scripts, script];
    return {
      type: 'saved',
      script,
      problems: source === 'wrong' ? [{ text: 'x', line: 1, column: null }] : [],
    } satisfies SaveResult;
  });
  const remove = vi.fn<Scripts['remove']>(async (id): Promise<RemoveResult> => {
    const { source } = state.scripts.find((each) => each.id === id)!;
    if (answers.includes(source!)) return { type: 'failed', problem: { text: `no to ${source}` } };
    state.scripts = state.scripts.filter((each) => each.id !== id);
    return { type: 'removed', undo: async () => ({ type: 'back' }) };
  });
  const importing = new Importing(found(...sources), {
    scripts: {
      state: state as unknown as ScriptsState,
      create(source) {
        const id: ScriptId = `script:${unsaved.size}${source}`;
        unsaved.set(id, source);
        return id;
      },
      write: (id) => void unsaved.delete(id),
      save,
      remove,
    },
    trial: () => trial,
    changed: () => {},
  });
  return { importing, save, remove, unsaved, state };
}
const restOf = ({ rest }: Importing) => rest.map(({ source }) => source);

test('nothing is stored before the press, then one after the other, and what is there already is not', async () => {
  const { importing, save } = setup(['a', 'wrong', 'b'], { list: [stored({ source: 'b' })] });
  expect([save.mock.calls, restOf(importing), importing.there.length]).toEqual([[], ['a', 'wrong'], 1]);
  await importing.start();
  expect(importing).toMatchObject({ done: 2, withError: 1, rest: [], problem: null, isRunning: false });
});

test('one that is refused holds up no other, and stays for the next press without a text left behind', async () => {
  const answers = ['b'];
  const { importing, unsaved } = setup(['a', 'b', 'c'], { answers });
  await importing.start();
  expect([importing.done, restOf(importing), importing.problem, unsaved.size]).toEqual([
    2,
    ['b'],
    { text: 'no to b' },
    0,
  ]);
  answers.pop();
  await importing.start();
  expect([importing.done, restOf(importing), importing.problem]).toEqual([3, [], null]);
});

test('three in a row: the storage is full or away, and the others are not tried', async () => {
  const { importing, save } = setup(['a', 'b', 'c', 'd', 'e'], { answers: ['a', 'b', 'c'] });
  await importing.start();
  expect([save.mock.calls.length, restOf(importing)]).toEqual([3, ['a', 'b', 'c', 'd', 'e']]);
});

test('stopped: the one on its way is stored, and the rest waits', async () => {
  const { importing } = setup(['a', 'b']);
  const all = importing.start();
  importing.stop();
  await all;
  expect([importing.done, restOf(importing)]).toEqual([1, ['b']]);
});

test('without prices nothing begins', async () => {
  const { importing, save } = setup(['a'], { trial: null });
  await importing.start();
  expect([save.mock.calls, restOf(importing), importing.problem?.text]).toEqual([
    [],
    ['a'],
    'The chart has no prices yet to try it with',
  ]);
});

test('the text of the first one is shown, then that of another one, also of one that is there already', () => {
  const { importing } = setup(['a', 'b', 'c'], { list: [stored({ source: 'c' })] });
  expect(importing.picked?.source).toBe('a');
  importing.pick(importing.there[0]!);
  expect(importing.picked?.source).toBe('c');
});

test('one undo for all of them, and they can be imported again', async () => {
  const { importing, state } = setup(['a', 'wrong', 'b']);
  await importing.start();
  await importing.undo();
  expect([state.scripts, importing.done, restOf(importing), importing.problem, importing.kept]).toEqual([
    [],
    0,
    ['a', 'wrong', 'b'],
    null,
    0,
  ]);
  await importing.start();
  expect(importing.done).toBe(3);
});

test('undo leaves what was changed since: a newer version, and a text that is not saved', async () => {
  const { importing, state, remove } = setup(['a', 'b', 'c', 'd']);
  await importing.start();
  state.scripts = state.scripts
    .map((each) => (each.source === 'a' ? { ...each, versionId: 'newer' } : each))
    .filter(({ source }) => source !== 'd');
  state.unsaved[state.scripts[1]!.id] = {};
  await importing.undo();
  // Somebody has deleted 'd' already.
  expect([remove.mock.calls.length, state.scripts.map(({ source }) => source), importing.kept, importing.done]).toEqual(
    [1, ['a', 'b'], 2, 0],
  );
  expect(restOf(importing)).toEqual(['c', 'd']);
});

test('undo that the storage refuses: the reason, and the next press goes on with the others', async () => {
  const answers: string[] = [];
  const { importing, state } = setup(['a', 'b'], { answers });
  await importing.start();
  answers.push('b');
  await importing.undo();
  expect([importing.done, restOf(importing), importing.problem]).toEqual([1, ['a'], { text: 'no to b' }]);
  answers.pop();
  await importing.undo();
  expect([state.scripts, importing.done, importing.problem]).toEqual([[], 0, null]);
});
