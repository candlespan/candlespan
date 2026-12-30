import { expect, test } from 'vitest';
import type { PaneRow } from '../../../src/controls/legend-view.ts';
import { legendRows } from '../../../src/legend-rows.ts';
import { rowsOf } from '../../../src/legend-rows/read.ts';

test('two rows with the same label have two keys, which stay in another order and another pane', () => {
  const [a, b] = [{ draw() {} }, { draw() {} }];
  const row = (layer: object, more = {}) => ({
    layer: layer as typeof a,
    view: {} as PaneRow['view'],
    label: 'SMA 20',
    values: [{ text: '1.00', color: 'red' }],
    ...more,
  });
  const pane = (...rows: ReturnType<typeof row>[]) => ({ top: 0, height: 100, rows });
  const first = rowsOf([pane(row(a), row(b))], {}).rows;
  const second = rowsOf([pane(row(b)), pane(row(a))], {}).rows;
  expect(first[0]!.key).not.toBe(first[1]!.key);
  expect(second.map(({ key, pane }) => [key, pane])).toEqual([
    [first[1]!.key, 0],
    [first[0]!.key, 1],
  ]);
  // What a trader has to know in any case is no value of an indicator.
  expect(rowsOf([pane(row(a, { always: true, label: 'VWAP: failed', values: [] }))], {})).toEqual({
    notices: ['VWAP: failed'],
    rows: [],
  });
  const note = { text: 'not available here', kind: 'quiet' } as const;
  expect(rowsOf([pane(row(a, { always: true, label: 'vwap', values: [], note }))], {}).notices).toEqual([
    'vwap: not available here',
  ]);
  const late = { text: '1', color: 'red', late: true };
  expect(rowsOf([pane(row(a, { label: 'Flow', values: [late], note }))], {}).rows).toMatchObject([
    { label: 'Flow', values: [late], note },
  ]);
  const notices = rowsOf([pane(row(a, { always: true, label: 'Flow', values: [late] }))], {
    texts: { ', late': ', opóźniona' },
  }).notices;
  expect(notices).toEqual(['Flow 1, opóźniona']);
});

test('legendRows wants a function', () => {
  expect(() => legendRows({ label: 'SMA' } as never)).toThrow(new TypeError('legendRows needs a function'));
  expect(legendRows(() => null)(0)).toBeNull();
});
