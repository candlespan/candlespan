import { expect, test } from 'vitest';
import type { EditorSession } from '../../../src/scripts/editor/session.ts';
import { listOf } from '../../../src/scripts/editor/menus.ts';
import type { ScriptsState } from '../../../src/scripts/types.ts';
import type { ModuleChart } from '../../../src/module-types.ts';

const text = ((words: string) => words) as ModuleChart['text'];
const session = { id: null, name: 'Trend' } as unknown as EditorSession;
const first = (state: Partial<ScriptsState>) =>
  listOf(text, session, { status: 'ready', scripts: [], unsaved: {}, waiting: null, ...state } as ScriptsState, [''])
    .items[0];

test('the button says which script is open, and the list marks that one', () => {
  const script = (id: string, name: string) => ({ id, name, program: {} });
  const scripts = [script('script:1', 'Trend'), script('script:2', 'Swing')];
  const state = { status: 'ready', scripts, unsaved: {}, waiting: null } as unknown as ScriptsState;
  const { items, ...button } = listOf(text, { id: 'script:2', name: 'Swing' } as unknown as EditorSession, state, ['']);
  expect(button).toEqual({ name: 'My scripts', caption: 'Swing', label: 'My scripts: Swing', icon: '' });
  expect(items.slice(0, 2)).toMatchObject([
    { key: 'script:1', label: 'Trend', choice: { is: 'one', on: false } },
    { key: 'script:2', label: 'Swing', choice: { is: 'one', on: true } },
  ]);
});

test('a list that did not arrive says so before everything else, with the reason, and can be asked for again', () => {
  const failed = { key: 'reload', label: 'Try again' };
  const note = 'Your scripts could not be loaded. Nothing was deleted';
  expect(first({ status: 'failed' })).toEqual({ ...failed, note });
  const problem = { text: 'The server did not answer' };
  expect(first({ status: 'failed', problem })).toEqual({ ...failed, note: `${note}. The server did not answer` });
  // A part of it is there.
  expect(first({ problem })).toEqual({ ...failed, note: `${note}. The server did not answer` });
  for (const status of ['ready', 'loading'] as const) {
    expect(first({ status })).toMatchObject({ label: 'New script' });
  }
});
