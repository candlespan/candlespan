import { expect, test, vi } from 'vitest';
import type { PartsInChart } from '../../../src/indicators/source.ts';
import { scripts } from '../../../src/scripts.ts';
import { scriptEditor, type ScriptEditorApi } from '../../../src/scripts/editor.ts';
import type { ScriptId, Scripts } from '../../../src/scripts/types.ts';
import { FakeChart } from '../../helpers/fake-module.ts';

// It is still loading, or cannot be loaded.
vi.mock('../../../src/scripts/editor/open-editor.ts', () => {
  throw new Error('404');
});

function setup() {
  const parts: PartsInChart<ScriptId> = {};
  const scripts = [
    { id: 'script:own', source: 'a' },
    { id: 'script:broker', source: null },
  ];
  const mine = { inChart: () => parts, state: { scripts, unsaved: { 'script:new': {} } } } as unknown as Scripts;
  const chart = new FakeChart();
  chart.host.set([scriptEditor({ scripts: mine })]);
  return { chart, parts, api: chart.host.apis.scriptEditor as ScriptEditorApi };
}

test('the error about wrong "scripts" names the function that a page imports', () => {
  const wrong = () => scriptEditor({ scripts: {} as Scripts });
  expect(wrong).toThrow(new TypeError(`scriptEditor: "scripts" has to be what ${scripts.name}(…) gives`));
});

test('it is open from the call on, and no more when it could not be loaded', async () => {
  const { api, chart } = setup();
  expect([api.isOpen, api.now]).toEqual([false, null]);
  api.open();
  expect([api.isOpen, api.now]).toEqual([true, null]);
  api.close();
  expect(api.isOpen).toBe(false);
  api.open('script:own');
  await vi.waitFor(() => expect(chart.errors).toHaveLength(1));
  expect(api.isOpen).toBe(false);
});

test('the page hears when it opens and closes, also when it could not be loaded', async () => {
  const { api, chart } = setup();
  const heard: boolean[] = [];
  const end = api.watch(() => heard.push(api.isOpen));
  api.watch(() => {
    throw new Error('page');
  });
  expect(chart.errors).toHaveLength(1);
  api.open();
  api.open('script:own');
  api.close();
  api.open();
  await vi.waitFor(() => expect(heard).toEqual([false, true, false, true, false]));
  end();
  api.open();
  expect([api.isOpen, heard.length]).toEqual([true, 5]);
});

test('the list of indicators can open what has a text for the trader', () => {
  const { api, parts } = setup();
  expect(
    (['script:own', 'script:broker', 'script:new', 'script:other'] as const).map((id) => parts.canOpen?.(id)),
  ).toEqual([true, false, true, false]);
  parts.open?.('script:own');
  expect(api.isOpen).toBe(true);
});
