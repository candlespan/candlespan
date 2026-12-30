// What a set would be on this chart. The rows with changes are in check.test.ts.
import { expect, test, vi } from 'vitest';
import { planOf } from '../../../../src/indicators/sets/plan.ts';
import type { SetsHost } from '../../../../src/indicators/sets/types.ts';
import { translate } from '../../../../src/text.ts';

test('only an indicator whose list did not come can be asked for again, and it asks for that one', () => {
  const reload = vi.fn<(id: string) => void>();
  const why = { 'list:a': 'not loaded', 'list:b': 'loading', 'list:c': 'missing' } as const;
  const host = {
    list: {
      preview: ({ id }: { id: keyof typeof why }) => ({
        id,
        key: '',
        name: null,
        inputs: {},
        why: why[id],
        says: null,
      }),
    },
    catalog: { reload },
    chart: { text: (text: string) => translate(undefined, text) },
  } as unknown as SetsHost;
  const rows = planOf({ id: 'mine:a', name: 'A', active: Object.keys(why).map((id) => ({ id })) }, host, undefined);
  expect(rows.map(({ title, next }) => [title, next])).toEqual(Object.keys(why).map((id) => [id, null]));
  expect(rows.map((row) => typeof row.reload)).toEqual(['function', 'undefined', 'undefined']);
  rows[0]!.reload!();
  expect(reload.mock.calls).toEqual([['list:a']]);
});
