import { expect, test, vi } from 'vitest';
import { Basis, type PastBars } from '../../../src/alerts/basis.ts';
import type { Bar, SymbolInfo } from '../../../src/types.ts';
import { settle } from '../../helpers/some-alerts.ts';
import { FakeClock } from '../../helpers/fake-clock.ts';

const DAY = 86_400_000;
const symbol: SymbolInfo = { id: 'AAPL', name: '', tickSize: 0.01, timezone: 'UTC', intervals: ['1m', '1D'] };
const bar = (time: number, price: number): Bar => ({
  time,
  open: price,
  high: price + 1,
  low: price - 1,
  close: price,
});
const { signal } = new AbortController();
/** Set on day 20 at 102, on a chart of days. */
const alert = { symbolId: 'AAPL', bar: { time: 20 * DAY, interval: '1D', open: 102 } } as const;

function setup(price: number, from = 0, past: PastBars = async () => []) {
  const changed = vi.fn<() => void>();
  const clock = new FakeClock();
  const basis = new Basis({ clock, changed: () => changed(), report() {} });
  const asked = vi.fn<PastBars>(past);
  const data = {
    symbol,
    interval: '1D' as const,
    complete: false,
    waited: 0,
    bars: Array.from({ length: 30 - from }, (_, i) => bar((from + i) * DAY, price)),
  };
  return { since: () => basis.since(alert, data, asked, signal), changed, asked, clock };
}

test('the open of then tells of a split', () => {
  expect(setup(102).since()).toBe('same');
  expect(setup(51).since()).toBe('changed');
});

test('where the bar of then is not loaded the datafeed is asked once, for days', async () => {
  for (const [price, found] of [
    [102, 'same'],
    [51, 'changed'],
  ] as const) {
    const { since, changed, asked } = setup(price, 25, async () => [19, 20, 21].map((day) => bar(day * DAY, price)));
    expect([since(), since()]).toEqual(['asking', 'asking']);
    await settle();
    expect([since(), changed.mock.calls.length, asked.mock.calls]).toEqual([
      found,
      1,
      [['1D', 22 * DAY, 5, expect.any(AbortSignal)]],
    ]);
  }
});

test('when the datafeed does not have the bars of then, it stays unknown', async () => {
  const { since, asked, clock } = setup(102, 25);
  since();
  await settle();
  expect([since(), asked.mock.calls.length, clock.waiting]).toEqual(['unknown', 1, 0]);
});

test('a question that failed is asked again after 15 seconds', async () => {
  let isDown = true;
  const { since, asked, clock } = setup(102, 25, async () => {
    if (isDown) throw new Error('down');
    return [19, 20, 21].map((day) => bar(day * DAY, 102));
  });
  since();
  await settle();
  expect([since(), asked.mock.calls.length]).toEqual(['asking', 1]);
  isDown = false;
  clock.advance(15_000);
  await settle();
  expect([since(), asked.mock.calls.length]).toEqual(['same', 2]);
});

/** Asks for whatever alert and data a test gives, and keeps what the datafeed was asked. */
function anySetup(past: PastBars = async () => []) {
  const clock = new FakeClock();
  const [changed, errors] = [vi.fn<() => void>(), [] as string[]];
  const asked = vi.fn<PastBars>(past);
  const basis = new Basis({ clock, changed, report: (error) => void errors.push((error as Error).message) });
  const data = (more: object = {}) =>
    ({
      symbol,
      interval: '1D',
      complete: false,
      waited: 0,
      bars: [25, 26, 27, 28, 29].map((day) => bar(day * DAY, 102)),
      ...more,
    }) as Parameters<Basis['since']>[1];
  return { basis, clock, changed, errors, asked, data };
}

test('an alert without a bar of then cannot be compared, and nothing is asked', () => {
  const { basis, data, asked } = anySetup();
  expect([basis.since({ symbolId: 'AAPL', bar: undefined }, data(), asked, signal), asked.mock.calls]).toEqual([
    'unknown',
    [],
  ]);
});

test('older bars that the chart loads later, or the word that there are none, answer at once', () => {
  const { basis, data, asked } = anySetup(() => new Promise(() => {}));
  expect(basis.since(alert, data(), asked, signal)).toBe('asking');
  expect(
    basis.since(alert, data({ bars: Array.from({ length: 30 }, (_, day) => bar(day * DAY, 51)) }), asked, signal),
  ).toBe('changed');
  // The bar of then is the first one of all, which is whole only if nothing is before it.
  const young = { interval: '4h', bars: [bar(20 * DAY + 4 * 3_600_000, 102), bar(21 * DAY, 102)] };
  expect(basis.since(alert, data(young), asked, signal)).toBe('asking');
  expect(basis.since(alert, data({ ...young, complete: true }), asked, signal)).toBe('same');
});

test('two alerts are compared each with the bar of its own', async () => {
  const { basis, data, asked } = anySetup(async (_, before) => [-3, -2, -1].map((day) => bar(before + day * DAY, 102)));
  const other = { symbolId: 'AAPL', bar: { ...alert.bar, time: 18 * DAY, open: 204 } };
  const both = () => [alert, other].map((each) => basis.since(each, data(), asked, signal));
  both();
  await settle();
  expect([both(), asked.mock.calls.length]).toEqual([['same', 'changed'], 2]);
});

test('an answer is kept when only the scope is another one, as after another interval', async () => {
  const { basis, data, asked } = anySetup(async () => [19, 20, 21].map((day) => bar(day * DAY, 102)));
  const before = new AbortController();
  basis.since(alert, data(), asked, before.signal);
  await settle();
  before.abort();
  expect([basis.since(alert, data(), asked, signal), asked.mock.calls.length]).toEqual(['same', 1]);
});

test('with another symbol, or at the end, nothing is asked again and a late answer is no news', async () => {
  const other = { symbolId: 'MSFT', bar: { ...alert.bar, time: 27 * DAY } };
  for (const leave of [
    ({ basis, data, asked }: ReturnType<typeof anySetup>) =>
      void basis.since(other, data({ symbol: { ...symbol, id: 'MSFT' } }), asked, signal),
    ({ basis }: ReturnType<typeof anySetup>) => basis.end(),
  ]) {
    const down = anySetup(async () => {
      throw new Error('down');
    });
    down.basis.since(alert, down.data(), down.asked, signal);
    await settle();
    expect(down.clock.waiting).toBe(1);
    leave(down);
    expect(down.clock.waiting).toBe(0);
    let end = (_: 'answer' | 'fail') => {};
    const slow = anySetup(
      () =>
        new Promise((resolve, reject) => (end = (how) => (how === 'answer' ? resolve([]) : reject(new Error('down'))))),
    );
    for (const how of ['answer', 'fail'] as const) {
      slow.basis.since(alert, slow.data(), slow.asked, signal);
      await settle();
      leave(slow);
      end(how);
      await settle();
    }
    expect([slow.changed.mock.calls.length, slow.errors]).toEqual([0, []]);
    slow.clock.advance(15_000);
    expect(slow.asked).toHaveBeenCalledTimes(2);
  }
});

test('who leaves the symbol is told nothing, and nothing is asked again for them', async () => {
  const { basis, data, asked, errors, clock, changed } = anySetup(() => new Promise(() => {}));
  const scope = new AbortController();
  basis.since(alert, data(), asked, scope.signal);
  scope.abort();
  await settle();
  expect([errors, clock.waiting, changed.mock.calls.length]).toEqual([[], 0, 0]);
});

test('a question without an answer is aborted after 30 seconds, and with the symbol, and one that has left asks no more', async () => {
  const { basis, data, asked, errors, clock } = anySetup(() => new Promise(() => {}));
  const scope = new AbortController();
  const open = () => asked.mock.calls.map(([, , , { aborted }]) => !aborted);
  basis.since(alert, data(), asked, scope.signal);
  await settle();
  clock.advance(29_999);
  expect(open()).toEqual([true]);
  clock.advance(1);
  await settle();
  expect([open(), errors]).toEqual([
    [false],
    ['The prices of before cannot be compared, and are asked for again: no answer within 30 seconds'],
  ]);
  clock.advance(15_000);
  await settle();
  expect(open()).toEqual([false, true]);
  clock.advance(30_000);
  await settle();
  scope.abort();
  clock.advance(15_000);
  await settle();
  expect([open(), clock.waiting]).toEqual([[false, false], 0]);
});

test('a datafeed without days is asked for the bars that the alert was set on', async () => {
  const { basis, data, asked } = anySetup();
  basis.since(
    { symbolId: 'AAPL', bar: { ...alert.bar, interval: '1h' } },
    data({ symbol: { ...symbol, intervals: ['1m', '1h'] }, interval: '1h' }),
    asked,
    signal,
  );
  await settle();
  expect(asked.mock.calls).toEqual([['1h', 20 * DAY + 3_600_000, 5, expect.any(AbortSignal)]]);
});

test('days that begin after the one of then prove nothing', async () => {
  const { basis, data, asked } = anySetup(async () => [bar(20 * DAY + 3_600_000, 51)]);
  const early = { symbolId: 'AAPL', bar: { ...alert.bar, interval: '1h' } } as const;
  const now = data({ symbol: { ...symbol, intervals: ['1m', '1h'] }, interval: '1h' });
  basis.since({ ...early, bar: { ...early.bar, interval: '4h' } }, now, asked, signal);
  await settle();
  expect(basis.since({ ...early, bar: { ...early.bar, interval: '4h' } }, now, asked, signal)).toBe('unknown');
});

test('a datafeed that stays down is told to the page once', async () => {
  const { basis, data, asked, errors, clock } = anySetup(async () => {
    throw new Error('down');
  });
  basis.since(alert, data(), asked, signal);
  for (let i = 0; i < 3; i++) {
    await settle();
    clock.advance(15_000);
  }
  await settle();
  expect([asked.mock.calls.length, errors]).toEqual([
    4,
    ['The prices of before cannot be compared, and are asked for again: down'],
  ]);
});

test('an alert of a chart of minutes is compared with days, which reach back further', async () => {
  const { basis, data, asked } = anySetup();
  basis.since({ symbolId: 'AAPL', bar: { ...alert.bar, interval: '1m' } }, data({ interval: '1m' }), asked, signal);
  await settle();
  expect(asked.mock.calls).toEqual([['1D', 22 * DAY, 5, expect.any(AbortSignal)]]);
});
