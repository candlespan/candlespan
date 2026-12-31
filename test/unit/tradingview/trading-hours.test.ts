import { expect, test } from 'vitest';
import { checkHours } from '../../../src/time/hours.ts';
import { tradingHours } from '../../../src/tradingview/trading-hours.ts';

const weekdays = (...sessions: string[]) =>
  Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri'].map((day) => [day, sessions]));

test.each([
  ['0930-1600', ['09:30-16:00']],
  ['0905-1600', ['09:05-16:00']],
  ['1700-1600', ['17:00-16:00']],
  ['1700F1-1600', ['17:00-16:00']],
  ['1700-1700', ['17:00-17:00']],
  ['1700-0000', ['17:00-00:00']],
  ['0900-1130,1230-1530', ['09:00-11:30', '12:30-15:30']],
  ['0900-2530', ['09:00-25:30']],
  ['1230-1530,0900-1130', ['09:00-11:30', '12:30-15:30']],
])('%s', (session, sessions) => {
  const hours = tradingHours({ session });
  expect(hours).toEqual({ week: weekdays(...sessions) });
  expect(checkHours(hours)).toBeNull();
});

test('days of their own', () => {
  expect(tradingHours({ session: '0930-1600:246' })).toEqual({
    week: { mon: ['09:30-16:00'], wed: ['09:30-16:00'], fri: ['09:30-16:00'] },
  });
  const all = ['00:00-24:00'];
  expect(tradingHours({ session: '0000-0000:1234567' })).toEqual({ week: { ...weekdays(...all), sat: all, sun: all } });
});

test('around the clock', () => {
  expect(tradingHours({ session: '24x7' })).toBe('24/7');
  expect(tradingHours({ session: '1;24x7', session_holidays: '' })).toBe('24/7');
  const short = tradingHours({ session: '24x7', corrections: '0000-1200:20261224', session_holidays: '20261225' });
  expect(short).toMatchObject({
    week: { sun: ['00:00-24:00'] },
    exceptions: { '2026-12-24': ['00:00-12:00'], '2026-12-25': [] },
  });
});

test.each([
  '2100F1-2300F1,0900-1130',
  '0100F1-0200',
  '1700F3-1600',
  '1900F3-1900:2',
  '0900-1200,1100-1500',
  'rubbish',
  '',
  undefined,
])('what our hours cannot say is left out: %s', (session) => expect(tradingHours({ session })).toBeUndefined());

test('corrections alone tell no holidays', () => {
  expect(tradingHours({ session: '0930-1600', corrections: '0930-1300:20261224' })).toEqual({
    week: weekdays('09:30-16:00'),
  });
});

test('holidays and corrections. A date in both is closed', () => {
  const given = {
    session: '0930-1600',
    corrections: '0930-1300:20261224,20270101',
    session_holidays: '20261225,20270101',
  };
  expect(tradingHours(given)).toEqual({
    week: weekdays('09:30-16:00'),
    exceptions: { '2026-12-24': ['09:30-13:00'], '2026-12-25': [], '2027-01-01': [] },
  });
  expect(checkHours(tradingHours(given))).toBeNull();
  // One that we cannot say must not look like a usual day.
  expect(tradingHours({ ...given, corrections: '1700F3-1600:20261228' })).toBeUndefined();
});

test.each(['', '2026-12-25', '20261340', '20261225,20261340', '20261225,'])(
  'holidays that cannot be read count as not told: "%s"',
  (session_holidays) => {
    expect(tradingHours({ session: '0930-1600', session_holidays })).toEqual({ week: weekdays('09:30-16:00') });
  },
);
