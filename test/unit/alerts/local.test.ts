import { expect, test, vi } from 'vitest';
import type { Alert, AlertChange } from '../../../src/alerts/types.ts';
import { alertsIn } from '../../../src/storage/alerts.ts';
import { texts } from '../../../src/storage/texts.ts';
import { memoryTable } from '../../helpers/storage/memory-table.ts';

const { signal } = new AbortController();
const create = (id: string, price = 100): AlertChange => ({
  kind: 'create',
  requestId: `r-${id}`,
  id,
  value: {
    symbolId: 'AAPL',
    rule: { kind: 'price', price, when: 'reaches' },
    text: '',
    paused: false,
    channels: [],
    bar: { time: 0, interval: '1m', open: 99 },
  },
});
const FIRED = { time: 5, price: 101 };

/** Two tabs with one database. */
function setup(clock = () => 0) {
  const table = memoryTable();
  const [one, two] = [alertsIn('ann', 'demo', table, clock), alertsIn('ann', 'demo', table, clock)];
  const first = async () => (await one.getAlerts(signal)).alerts[0] as Alert;
  return { table, one, two, first };
}

test('a new alert is there for the other tab, and each feed has its own', async () => {
  const { table, one, two } = setup();
  const heard = vi.fn<() => void>();
  const leave = one.watch(heard, () => {});
  expect(await one.save(create('a'), signal)).toEqual({
    rev: 1,
    alerts: [{ id: 'a', rev: 1, fired: null, ...(create('a') as { value: object }).value }],
  });
  expect((await two.getAlerts(signal)).alerts).toHaveLength(1);
  expect((await alertsIn('ann', 'other', table).getAlerts(signal)).alerts).toEqual([]);
  expect([heard.mock.calls.length, table.tell.mock.calls]).toEqual([1, [['alerts']]]);
  leave();
  await one.save(create('b'), signal);
  expect(heard).toHaveBeenCalledTimes(1);
});

test('of two tabs that see the same price one lets the alert fire', async () => {
  const { one, two, first } = setup();
  await one.save(create('a'), signal);
  const alert = await first();
  const answers = await Promise.all([one.fire(alert, FIRED), two.fire(alert, { ...FIRED, price: 102 })]);
  expect(answers.map((answer) => !!answer)).toEqual([true, false]);
  expect((await first()).fired).toEqual(FIRED);
});

test('one that was moved, paused or removed meanwhile does not fire, and is not written over', async () => {
  const { one, two, first } = setup();
  await one.save(create('a'), signal);
  const seen = await first();
  const { rule, text, channels } = seen;
  await two.save(
    { kind: 'change', requestId: 'r', id: 'a', basedOn: seen.rev, value: { rule, text, channels, paused: true } },
    signal,
  );
  expect(await one.fire(seen, FIRED)).toBeNull();
  expect(await one.fire(await first(), FIRED)).toBeNull();
  expect(await one.save({ kind: 'remove', requestId: 'r', id: 'a', basedOn: seen.rev }, signal)).toEqual({
    refused: { text: texts.changed },
  });
  await two.save({ kind: 'remove', requestId: 'r', id: 'a', basedOn: (await first()).rev }, signal);
  expect(await one.fire(seen, FIRED)).toBeNull();
  expect(await first()).toBeUndefined();
});

test.each<[string, (alert: Alert) => object, boolean]>([
  ['another price', ({ rule }) => ({ rule: { ...rule, price: 105 } }), false],
  ['another direction', ({ rule }) => ({ rule: { ...rule, when: 'above' } }), false],
  ['chosen again on a later bar', () => ({ bar: { time: 60_000, interval: '1m', open: 99 } }), false],
  ['confirmed on the same bar after a split', () => ({ bar: { time: 0, interval: '1m', open: 49.5 } }), false],
  ['confirmed on a longer bar', () => ({ bar: { time: 0, interval: '1h', open: 99 } }), false],
  ['only another message', () => ({ text: 'Sell' }), true],
])('another tab has changed it since this one saw the price: %s', async (_, change, fires) => {
  const { one, two, first } = setup();
  await one.save(create('a'), signal);
  await one.save(create('b'), signal);
  const seen = await first();
  const { rule, text, channels, bar } = seen;
  await two.save(
    {
      kind: 'change',
      requestId: 'r',
      id: 'a',
      basedOn: seen.rev,
      value: { rule, text, channels, bar, paused: false, ...change(seen) },
    } as AlertChange,
    signal,
  );
  expect(!!(await one.fire(seen, FIRED))).toBe(fires);
  // The other alert is as it was.
  expect((await one.getAlerts(signal)).alerts.find(({ id }) => id === 'b')).toMatchObject({ rev: 2, fired: null });
  expect((await one.getAlerts(signal)).alerts.find(({ id }) => id === 'a')?.fired).toEqual(fires ? FIRED : null);
});

test('an alert that was made without a bar fires too, and once', async () => {
  const { one, two, first } = setup();
  const { value, ...rest } = create('a') as Extract<AlertChange, { kind: 'create' }>;
  await one.save({ ...rest, value: { ...value, bar: undefined } }, signal);
  const alert = await first();
  expect((await one.fire(alert, FIRED))?.alerts).toMatchObject([{ id: 'a', fired: FIRED }]);
  expect(await two.fire(alert, FIRED)).toBeNull();
});

test('a change keeps what it does not name, and one that has fired stays as it is', async () => {
  const { one, first } = setup();
  await one.save(create('a'), signal);
  const { rev, rule, text, channels } = await first();
  const change = (basedOn: number | undefined, price: number): AlertChange => ({
    kind: 'change',
    requestId: 'r',
    id: 'a',
    basedOn,
    value: { rule: { ...rule, price }, text, channels, paused: false },
  });
  await one.save(change(rev, 105), signal);
  expect(await first()).toMatchObject({ rev: 2, symbolId: 'AAPL', rule: { price: 105 }, bar: { open: 99 } });
  await one.fire(await first(), FIRED);
  expect(await one.save(change(3, 110), signal)).toEqual({ refused: { text: texts.changed } });
});

test('the number of a change is the time, and always higher than the one before, also when the clock goes back', async () => {
  let time = 1000;
  const { table, one, two } = setup(() => time);
  // As version 0.1.4 has stored it.
  await table.change(async (rows) => rows.put(['alerts', 'demo'], { rev: 7, alerts: [] }));
  const revs: unknown[] = [];
  for (const [id, now] of [
    ['a', 1000],
    ['b', 1000],
    ['c', 500],
    ['d', 2000],
  ] as const) {
    time = now;
    const answer = await (id === 'b' ? two : one).save(create(id), signal);
    revs.push(answer && 'rev' in answer && [answer.rev, answer.alerts.at(-1)!.rev]);
  }
  expect(revs).toEqual([1000, 1001, 1002, 2000].map((rev) => [rev, rev]));
});

test('a full or closed browser says so, and nothing is written over that cannot be read', async () => {
  for (const [name, text] of [
    ['QuotaExceededError', texts.full],
    ['SecurityError', texts.closed],
  ] as const) {
    const table = { ...memoryTable(), change: () => Promise.reject(new DOMException('no', name)) };
    expect(await alertsIn('ann', 'demo', table).save(create('a'), signal)).toEqual({ refused: { text } });
  }
  const table = memoryTable();
  await table.change(async (rows) => rows.put(['alerts', 'demo'], 'broken'));
  const { getAlerts, save } = alertsIn('ann', 'demo', table);
  await expect(getAlerts(signal)).rejects.toThrow('cannot be read');
  await save(create('a'), signal);
  expect(await table.change((rows) => rows.get(['alerts', 'demo']))).toBe('broken');
});
