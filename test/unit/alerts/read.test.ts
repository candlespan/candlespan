import { expect, test } from 'vitest';
import { readAlert, readList } from '../../../src/alerts/read.ts';
import { alertAt } from '../../helpers/some-alerts.ts';

test('a plain row is enough, also with null for what is missing, and all of it is a frozen copy', () => {
  const raw = { ...alertAt(103), text: null, paused: null, channels: null, fired: null, rev: null, tickSize: null };
  const alert = readAlert(raw);
  expect(alert).toEqual({ ...alertAt(103), text: '', paused: false, channels: [], fired: null });
  expect(readAlert(alertAt(103))).toEqual(alert);
  expect([alert, alert.rule, alert.channels].every(Object.isFrozen)).toBe(true);
  (raw.rule as { price: number }).price = 1;
  expect(alert.rule.price).toBe(103);
});

test('one that has fired is not paused', () => {
  expect(readAlert(alertAt(103, { paused: true, fired: { time: 5, price: 103.2 } }))).toMatchObject({
    paused: false,
    fired: { time: 5, price: 103.2 },
  });
});

test('one row that cannot be read costs the whole list, with its place and the reason', () => {
  const reason = (raw: unknown) => {
    try {
      return String(readList({ alerts: [alertAt(1), raw] }).alerts.length);
    } catch (error) {
      return (error as Error).message;
    }
  };
  expect(reason(alertAt(2))).toBe('2');
  expect(reason(alertAt(1))).toBe('alerts[1]: there is another one with the id "at-1"');
  expect(reason({ ...alertAt(2), id: 7 })).toBe('alerts[1]: "id" must be a text');
  expect(reason({ ...alertAt(2), symbolId: '' })).toBe('alerts[1]: "symbolId" must be a text');
  for (const rule of [
    undefined,
    { kind: 'price', price: '2', when: 'up' },
    { kind: 'price', price: NaN, when: 'up' },
    { kind: 'price', price: 2, when: 'over' },
    { kind: 'rsi', price: 2, when: 'up' },
  ]) {
    expect(reason({ ...alertAt(2), rule })).toContain('alerts[1]: "rule" must be { kind: \'price\'');
  }
  expect(reason(alertAt(2, { channels: ['a', 'a'] }))).toContain('"channels" must be');
  expect(reason(alertAt(2, { rev: 1.5 }))).toContain('"rev" must be');
  expect(reason(alertAt(2, { tickSize: 0 }))).toContain('"tickSize" must be');
  expect(reason(alertAt(2, { fired: { time: 1.5, price: 2 } }))).toContain('"fired" must have');
  expect(() => readList([alertAt(1)])).toThrow('expected { alerts } with a list');
  expect(() => readList({ alerts: [], rev: -1 })).toThrow('"rev" of the list');
});

test('what an alert has is all kept', () => {
  const full = {
    ...alertAt(103),
    text: 'Sell',
    paused: true,
    channels: ['push'],
    rev: 4,
    tickSize: 0.05,
    bar: { time: 5, interval: '1m', open: 102 },
  } as const;
  const alert = readAlert({ ...full, bar: { ...full.bar, close: 7 }, extra: 1 });
  expect(alert).toStrictEqual({ ...full, fired: null });
  expect(Object.isFrozen(alert.bar)).toBe(true);
  // What is missing is not there as undefined: a page can write it into JSON or a database.
  expect(Object.keys(readAlert(alertAt(103))).sort()).toEqual([
    'channels',
    'fired',
    'id',
    'paused',
    'rule',
    'symbolId',
    'text',
  ]);
});

test('each wrong value is named', () => {
  const reason = (more: object) => () => readAlert({ ...alertAt(2), ...more });
  expect(() => readAlert('at-2')).toThrow('expected an alert, got at-2');
  expect(reason({ symbolId: ' ' })).toThrow('"symbolId" must be a text');
  expect(reason({ rule: null })).toThrow(`"rule" must be { kind: 'price', price, when: 'reaches' | 'up' | 'down' }`);
  expect(reason({ text: 5 })).toThrow('"text" must be a text');
  expect(reason({ paused: 1 })).toThrow('"paused" must be true or false');
  for (const channels of ['ab', { 0: 'a' }, [1]]) {
    expect(reason({ channels })).toThrow('"channels" must be a list of different names');
  }
  const bar = { time: 5, interval: '1m', open: 102 };
  for (const wrong of [
    7,
    {},
    { ...bar, time: '5' },
    { ...bar, time: 1.79e18 },
    { ...bar, open: NaN },
    { ...bar, interval: '1x' },
    { ...bar, interval: 5 },
    { ...bar, interval: ['1m'] },
  ]) {
    expect(reason({ bar: wrong })).toThrow('"bar" must be { time, interval, open }');
  }
});
