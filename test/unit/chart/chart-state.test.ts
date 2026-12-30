import { expect, test } from 'vitest';
import { chartState, ENGLISH, shownWith } from '../../../src/chart/chart-state.ts';
import { themeOf } from '../../helpers/fake-module.ts';

const info = { id: 'AAPL', name: 'Apple', tickSize: 0.01, timezone: 'America/New_York', intervals: [] };

test('the clock of a chart: what was chosen, else that of the symbol, else nobody knows it', () => {
  const clock = (timezone: string | undefined, kind: 'loading' | 'ready') =>
    chartState(
      { symbol: 'AAPL', interval: '1h', timezone },
      { kind, live: true },
      info,
      themeOf('default'),
      ENGLISH,
      shownWith(),
      8,
    ).timezone;
  expect([
    clock(undefined, 'loading'),
    clock(undefined, 'ready'),
    clock('Asia/Tokyo', 'loading'),
    clock('Asia/Tokyo', 'ready'),
  ]).toEqual([null, 'America/New_York', 'Asia/Tokyo', 'Asia/Tokyo']);
});
