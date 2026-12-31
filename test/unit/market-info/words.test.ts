import { expect, test } from 'vitest';
import { pl } from '../../../src/i18n/pl.ts';
import { DAY, marketTimes } from '../../../src/market-info/days.ts';
import { hourRows } from '../../../src/market-info/hour-rows.ts';
import { stateAt, type Known } from '../../../src/market-info/state.ts';
import type { Fact, MarketHours } from '../../../src/market-info/types.ts';
import { duration, lineOf, valueOf, zoneIn, type Words } from '../../../src/market-info/words.ts';
import { timeTicks } from '../../../src/scale/time-labels.ts';
import { translate } from '../../../src/text.ts';
import type { Language } from '../../../src/types.ts';
import { HOURS } from '../../helpers/market-days.ts';

const NEW_YORK = 'America/New_York';
const wordsOf = (language: Language = { locale: 'en-US' }): Words => ({
  text: (english, values) => translate(language, english, values),
  locale: language.locale,
});
const known = (hours: MarketHours, more: Partial<Known> = {}): Known => ({
  times: marketTimes(hours, NEW_YORK, true, null),
  status: null,
  isFresh: true,
  isStatusFresh: true,
  isSure: true,
  ...more,
});

function line(
  time: string,
  hours: MarketHours,
  { language, zone = NEW_YORK, ...more }: Partial<Known> & { language?: Language; zone?: string } = {},
) {
  const now = Date.parse(time);
  return lineOf(stateAt(now, known(hours, more)), false, { now, zone, own: 'Europe/Warsaw' }, wordsOf(language));
}

test.each<[string, MarketHours, string | null]>([
  ['2026-12-23T15:00Z', HOURS.shares, null],
  ['2026-12-23T10:00Z', HOURS.shares, 'Pre-market · opens 15:30 your time'],
  ['2026-12-23T22:00Z', HOURS.shares, 'After hours · until Thu 02:00 your time'],
  ['2026-12-25T15:00Z', HOURS.shares, 'Market closed · Christmas · Pre-market from Mon 10:00 your time'],
  ['2026-12-21T03:00Z', HOURS.tokyo, 'Break · opens 04:30 your time'],
  ['2027-01-03T15:00Z', HOURS.shares, 'Market closed · Pre-market from ≈ Mon 10:00 your time'],
])('the line at %s', (time, hours, text) => expect(line(time, hours)).toBe(text));

test('the line in other states, on the same clock, and in Polish', () => {
  const OPEN = '2026-12-23T15:00Z';
  expect(line(OPEN, HOURS.shares, { status: undefined })).toBe('Market state not certain');
  expect(line(OPEN, HOURS.shares, { times: null })).toBe('Hours are not known');
  const status = { state: 'halted', reason: 'News pending', back: Date.parse('2026-12-23T19:30Z') } as const;
  expect(line(OPEN, HOURS.shares, { status, zone: 'Europe/Warsaw' })).toBe(
    'Trading halted · News pending · expected back 20:30',
  );
  expect(line(OPEN, HOURS.shares, { status, language: pl })).toBe(
    'Obrót wstrzymany · News pending · możliwy powrót 20:30 Twojego czasu',
  );
  const clocks = { now: 0, zone: 'UTC', own: 'UTC' };
  expect([lineOf(null, false, clocks, wordsOf()), lineOf(null, true, clocks, wordsOf())]).toEqual([
    null,
    'Market state not certain',
  ]);
});

function rows(time: string, hours: MarketHours, zone = NEW_YORK, more: Partial<Known> = {}) {
  const now = Date.parse(time);
  const all = known(hours, more);
  const times = all.times!;
  const days = Array.from({ length: 7 }, (_, i) => times.on(times.dayOf(now) + i * DAY));
  const list = hourRows({ days, state: stateAt(now, all) }, times, now, zone, wordsOf());
  return list?.map(({ label, value, detail, isOn, certain }) =>
    [isOn && '>', !certain && '≈', label, value, detail && `(${detail})`].filter(Boolean).join(' '),
  );
}

test('the hours of a share', () => {
  expect(rows('2026-12-23T15:00Z', HOURS.shares)).toEqual([
    'Today',
    'Pre-market 04:00 – 09:30',
    '> Main session 09:30 – 16:00',
    'After hours 16:00 – 20:00',
    'Thu, Dec 24 09:30 – 13:00 (Christmas Eve)',
    'Fri, Dec 25 Closed (Christmas)',
    'Mon, Dec 28 09:30 – 16:00',
    'Tue, Dec 29 09:30 – 16:00',
  ]);
  expect(rows('2026-12-25T15:00Z', HOURS.shares)!.slice(0, 3)).toEqual([
    'Today Closed (Christmas)',
    'Mon, Dec 28',
    'Pre-market 04:00 – 09:30',
  ]);
  // A halt: no session is on.
  expect(rows('2026-12-23T15:00Z', HOURS.shares, NEW_YORK, { status: { state: 'halted' } })![2]).toBe(
    'Main session 09:30 – 16:00',
  );
  // On another clock.
  expect(rows('2026-12-23T15:00Z', HOURS.shares, 'Asia/Tokyo')!.slice(0, 4)).toEqual([
    'Wed, Dec 23',
    'Pre-market 18:00 – 23:30',
    '> Main session 23:30 – Thu 06:00',
    'After hours Thu 06:00 – 10:00',
  ]);
});

test('sessions that touch are one, also with those before today', () => {
  expect(rows('2026-12-23T12:00Z', HOURS.forex)).toEqual([
    '> Sun, Dec 20 17:00 – Thu 17:00',
    'Fri, Dec 25 Closed (Christmas)',
    'Sun, Dec 27 17:00 – Tue 17:00',
  ]);
  // The holidays are known until the new year, so a row that goes on after it is in doubt.
  expect(rows('2026-12-30T12:00Z', HOURS.forex)).toEqual([
    '> ≈ Sun, Dec 27 17:00 – Fri 17:00',
    '≈ Sun, Jan 3 17:00 – Tue 17:00',
  ]);
  expect(rows('2026-12-23T12:00Z', HOURS.coins)).toBeUndefined();
  expect(rows('2026-12-23T12:00Z', { week: { mon: ['00:00-24:00'] } })).toEqual(['≈ Mon, Dec 28 00:00 – 24:00']);
});

test('in the evening the row of the session that is on comes first, and the one that has ended is gone', () => {
  expect(rows('2026-12-22T01:15Z', HOURS.futures)!.slice(0, 2)).toEqual([
    '> Today 18:00 – Tue 17:00',
    'Tue, Dec 22 18:00 – Wed 17:00',
  ]);
});

test('a break, a night, and a day with other hours and no name', () => {
  expect(rows('2026-12-21T03:00Z', HOURS.tokyo, 'Asia/Tokyo')!.slice(0, 4)).toEqual([
    'Today',
    'Main session 09:00 – 11:30',
    'Main session 12:30 – 15:30',
    'Tue, Dec 22 09:00 – 11:30, 12:30 – 15:30',
  ]);
  const futures = { ...HOURS.futures, exceptions: { '2026-12-24': ['18:00-13:15'] } };
  expect(rows('2026-12-23T12:00Z', futures)!.slice(0, 2)).toEqual([
    '> Tue, Dec 22 18:00 – Wed 17:00',
    'Today 18:00 – Thu 13:15 (Other hours than usual)',
  ]);
});

test('a day with early hours only, one that is in doubt, and one that ends at midnight', () => {
  const early: MarketHours = {
    week: { wed: { before: ['04:00-09:30'], main: [] }, thu: ['09:30-16:00'] },
    exceptions: { '2026-12-24': ['09:30-16:00'] },
  };
  expect(rows('2026-12-23T12:00Z', early)).toEqual([
    'Today',
    '> Pre-market 04:00 – 09:30',
    'Thu, Dec 24 09:30 – 16:00 (Other hours than usual)',
  ]);
  // They are over, and a usual day without a main session has no row.
  expect(rows('2026-12-23T15:00Z', early)).toEqual(['Thu, Dec 24 09:30 – 16:00 (Other hours than usual)']);
  const late: MarketHours = { week: { wed: ['20:00-24:00'], thu: ['00:00-02:00'] } };
  expect(rows('2026-12-23T12:00Z', late)).toEqual(['≈ Today 20:00 – Thu 02:00']);
  expect(rows('2026-12-23T12:00Z', { week: { wed: ['20:00-24:00', '09:00-10:00'] } })).toContain(
    '≈ Main session 20:00 – 24:00',
  );
});

test('of two main sessions one is on, and the others of the day are not', () => {
  const later = rows('2026-12-22T03:00Z', {
    week: { mon: ['20:00-23:00'], tue: ['09:00-11:00', '12:00-15:00'] },
    exceptions: {},
  })!;
  expect(later.filter((row) => row.startsWith('>'))).toHaveLength(1);
});

test('a length of time has its two largest units', () => {
  const of = (minutes: number, language?: Language) => duration(minutes * 60_000, wordsOf(language));
  expect([0.2, 59.5, 122, 1440, 70 * 60 + 5].map((minutes) => of(minutes))).toEqual([
    '1 min',
    '1 hr',
    '2 hr 2 min',
    '1 day',
    '2 days 22 hr',
  ]);
  // The axis keeps a format for days too.
  timeTicks(
    [0, DAY, 2 * DAY].map((time) => ({ time })),
    0,
    3,
    100,
    '1D',
    'UTC',
    'de',
  );
  expect(of(1500, { locale: 'de' })).toBe('1 Tg. 1 Std.');
  expect(of(122, pl)).toBe('2 godz. 2 min');
});

test.each<[Pick<Fact, 'value' | 'unit'>, string]>([
  [{ value: 3.33, unit: '%' }, '3.33\u00a0%'],
  [{ value: 100_000 }, '100,000'],
  [{ value: null, unit: 'USD' }, 'Not known'],
  [{ value: { day: '2027-02-12' } }, 'Fri, Feb 12, 2027'],
  [{ value: new Date('2026-12-28T14:30Z') }, 'Dec 28, 2026, 09:30'],
])('%o', (fact, text) => expect(valueOf(fact, NEW_YORK, wordsOf())).toBe(text));

test('the name of a clock', () => expect(zoneIn(0, NEW_YORK, wordsOf())).toBe('Eastern Time'));
