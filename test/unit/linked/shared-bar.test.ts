import { expect, test } from 'vitest';
import { sharedBar, type Market } from '../../../src/linked/shared-bar.ts';

const NEW_YORK = 'America/New_York';
const at = (...times: string[]) => times.map((time) => ({ time: Date.parse(time) }));
const market = (interval: Market['interval'], timezone = NEW_YORK): Market => ({ interval, timezone });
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
