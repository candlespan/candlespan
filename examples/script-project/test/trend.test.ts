import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tryScript } from '../tools/try-script.ts';

/** Bars whose four prices are the same. */
const csvOf = (closes: number[]) =>
  [
    'time,open,high,low,close,volume',
    ...closes.map((close, i) => [new Date(i * 900_000).toISOString(), close, close, close, close, 1].join()),
  ].join('\n');

test('the calm line is the average of the last bars', () => {
  const { answer } = tryScript('scripts/trend.ts', csvOf([10, 11, 12, 16]), { slow: 3 });
  assert.deepEqual(answer.values.calm, [null, null, 11, 13]);
});
