import { expect, test, vi } from 'vitest';
import type { TimeTravel } from '../../../src/time-travel.ts';
import { showTimes, type WantedTimes } from '../../../src/view/times.ts';

const asked = (wanted: WantedTimes) => {
  const go = vi.fn<TimeTravel['go']>(async () => true);
  void showTimes({ go } as unknown as TimeTravel, wanted);
  return go.mock.calls.length;
};

test('times that end before they begin throw, two days as well as two times', () => {
  expect(() => asked({ from: '2026-03-12', to: '2026-03-11' })).toThrow(
    new RangeError('view.times: "from" must not be after "to", got 2026-03-12 and 2026-03-11'),
  );
  expect(() => asked({ from: 2, to: 1 })).toThrow(RangeError);
});

test('one day, one time and what only the symbol can compare are asked for', () => {
  const day = Date.UTC(2026, 2, 12);
  for (const wanted of [
    { from: '2026-03-12', to: '2026-03-12' },
    { from: day, to: day },
    { from: '2026-03-12' },
    { from: '2026-03-12', to: day - 1 },
    { from: day + 1, to: '2026-03-12' },
  ]) {
    expect(asked(wanted)).toBe(1);
  }
});
