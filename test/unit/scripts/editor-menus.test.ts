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

test('a list that did not arrive says so before everything else, with the reason, and can be asked for again', () => {
  const failed = { key: 'reload', label: 'Try again' };
  const note = 'Your scripts could not be loaded. Nothing was deleted';
  expect(first({ status: 'failed' })).toEqual({ ...failed, note });
  const problem = { text: 'The server did not answer' };
  expect(first({ status: 'failed', problem })).toEqual({ ...failed, note: `${note}. The server did not answer` });
  // A part of it is there.
  expect(first({ problem })).toEqual({ ...failed, note: `${note}. The server did not answer` });
  for (const status of ['ready', 'loading'] as const) expect(first({ status })).toMatchObject({ label: 'New script' });
});
