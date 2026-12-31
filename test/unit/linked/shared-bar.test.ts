import { expect, test } from 'vitest';
import { sharedBar, type Market } from '../../../src/linked/shared-bar.ts';
import { sessionsIn } from '../../../src/time/sessions.ts';
import type { TradingHours } from '../../../src/types.ts';

const NEW_YORK = 'America/New_York';
const at = (...times: string[]) => times.map((time) => ({ time: Date.parse(time) }));
const market = (interval: Market['interval'], timezone = NEW_YORK, hours?: TradingHours): Market => ({
  interval,
  timezone,
  sessions: sessionsIn({ timezone, hours }),
});
const found = (bars: { time: number }[], own: Market, time: string, other: Market) =>
  sharedBar(bars, own, Date.parse(time), other);

const HOURS = at('2026-03-10T13:30Z', '2026-03-10T14:30Z', '2026-03-10T15:30Z', '2026-03-11T13:30Z');
const DAYS = at('2026-03-09', '2026-03-10', '2026-03-11', '2026-03-13');

test('shorter to longer and longer to shorter: the first bar that shares time', () => {
  expect(found(HOURS, market('1h'), '2026-03-10T15:25Z', market('5m'))).toBe(1);
  const fives = at('2026-03-10T14:35Z', '2026-03-10T14:40Z');
  expect(found(fives, market('5m'), '2026-03-10T14:30Z', market('1h'))).toBe(0);
});

test('nothing where the other market had no bar', () => {
  expect(found(HOURS, market('1h'), '2026-03-10T20:00Z', market('5m'))).toBe(null);
  expect(found(HOURS, market('1h'), '2026-03-10T13:25Z', market('5m'))).toBe(null);
  expect(found(HOURS, market('1h'), '2026-03-12T13:30Z', market('5m'))).toBe(null);
  expect(found([], market('1h'), '2026-03-12T13:30Z', market('5m'))).toBe(null);
  expect(found(DAYS, market('1D'), '2026-03-12', market('1D'))).toBe(null);
});

test('with a day or longer a shared date of the exchange counts', () => {
  expect(found(HOURS, market('1h'), '2026-03-11', market('1D'))).toBe(3);
  expect(found(DAYS, market('1D'), '2026-03-11T13:30Z', market('1h'))).toBe(2);
  // 01:00 in UTC is still the 10th in New York, and the 10th in Tokyo is that of Tokyo.
  expect(found(DAYS, market('1D'), '2026-03-11T01:00Z', market('1h'))).toBe(1);
  expect(found(DAYS, market('1D'), '2026-03-10T23:00Z', market('1h', 'Asia/Tokyo'))).toBe(2);
  expect(found(DAYS, market('1D'), '2026-03-09', market('1W'))).toBe(0);
  expect(found(at('2026-03-01', '2026-04-01'), market('1M'), '2026-04-15T14:00Z', market('4h'))).toBe(1);
});

test('with the hours of the symbol its trading day counts: Tuesday 18:00 of a future is Wednesday', () => {
  const session = ['18:00-17:00'];
  const week = { mon: session, tue: session, wed: session, thu: session, fri: session };
  const future = (interval: Market['interval']) => market(interval, NEW_YORK, { week });
  // 16:00 and 18:00 on Tuesday, 10:00 on Wednesday, 18:00 on Sunday.
  const hours = at('2026-03-10T20:00Z', '2026-03-10T22:00Z', '2026-03-11T14:00Z', '2026-03-15T22:00Z');
  const days = at('2026-03-10', '2026-03-11', '2026-03-16');
  expect(hours.map(({ time }) => sharedBar(days, future('1D'), time, future('1h')))).toEqual([0, 1, 1, 2]);
  expect(days.map(({ time }) => sharedBar(hours, future('1h'), time, future('1D')))).toEqual([0, 1, 3]);
  // The pause from 17:00 to 18:00 is in no session, and there the clock counts.
  expect(found(days, future('1D'), '2026-03-10T21:30Z', future('5m'))).toBe(0);
  expect(found(at('2026-03-09', '2026-03-16'), future('1W'), '2026-03-15T22:00Z', future('1h'))).toBe(1);
  // Two charts with hours share the time itself, as before.
  expect(found(hours, future('1h'), '2026-03-10T22:05Z', future('5m'))).toBe(1);
  expect(found(hours, future('1h'), '2026-03-10T23:05Z', future('5m'))).toBe(null);
  // Nobody has told the hours.
  expect(hours.map(({ time }) => sharedBar(days, market('1D'), time, market('1h')))).toEqual([0, 0, 1, null]);
});

test('bars around a session after midnight are found, also the one before it that is in no session', () => {
  const night = ['09:00-17:00', '25:00-27:00'];
  const own = (interval: Market['interval']) => market(interval, 'UTC', { week: { mon: night, tue: night } });
  // Monday 16:00, Tuesday 00:00, 01:00 and 09:00.
  const hours = at('2026-03-09T16:00Z', '2026-03-10T00:00Z', '2026-03-10T01:00Z', '2026-03-10T09:00Z');
  const days = at('2026-03-09', '2026-03-10');
  expect(hours.map(({ time }) => sharedBar(days, own('1D'), time, own('1h')))).toEqual([0, 0, 0, 1]);
  expect(days.map(({ time }) => sharedBar(hours, own('1h'), time, own('1D')))).toEqual([0, 3]);
});

test('a bar that goes on after midnight is of the day on which it began', () => {
  const fives = at('2026-03-10T20:00Z', '2026-03-11T00:00Z');
  expect(found(fives, market('5h', 'UTC'), '2026-03-11', market('1D', 'UTC'))).toBe(1);
  expect(found(DAYS, market('1D', 'UTC'), '2026-03-10T20:00Z', market('5h', 'UTC'))).toBe(1);
  // One of two days has both.
  expect(found(at('2026-03-10'), market('48h', 'UTC'), '2026-03-11', market('1D', 'UTC'))).toBe(0);
});

test('a bar in which the week opens is of the day of that session, and one that ends before it is not', () => {
  const four = market('4h', NEW_YORK, { week: { mon: ['18:00-17:00'] } });
  const days = at('2026-03-13', '2026-03-15', '2026-03-16');
  // Sunday 16:00 and 14:00 in New York.
  expect(found(days, market('1D'), '2026-03-15T20:00Z', four)).toBe(2);
  expect(found(days, market('1D'), '2026-03-15T18:00Z', four)).toBe(1);
});
