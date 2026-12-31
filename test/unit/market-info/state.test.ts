import { describe, expect, test } from 'vitest';
import { checkMarketHours, marketTimes } from '../../../src/market-info/days.ts';
import { stateAt, type Known } from '../../../src/market-info/state.ts';
import type { MarketHours, MarketMoment } from '../../../src/market-info/types.ts';
import { readHours } from '../../../src/time/hours.ts';
import { sessionsOf } from '../../../src/time/sessions.ts';
import { HOURS } from '../../helpers/market-days.ts';

const ZONE = 'America/New_York';
const timesOf = (hours: MarketHours, isSure = true) => marketTimes(hours, ZONE, isSure, null);
const write = (moment: MarketMoment | null) =>
  moment && `${moment.certain ? '' : '≈ '}${new Date(moment.time).toISOString().slice(0, 16)}`;

/** As a text: what it is, the reason, what is next, and when the main session begins. */
function at(time: string, hours: MarketHours | null, more: Partial<Known> = {}) {
  const known: Known = {
    times: hours && timesOf(hours, more.isSure),
    status: null,
    isFresh: true,
    isStatusFresh: more.isFresh ?? true,
    isSure: true,
    ...more,
  };
  const { is, certain, reason, next, opens } = stateAt(Date.parse(time), known);
  const change = next && [next.what, next.phase, write(next)].filter(Boolean).join(' ');
  return [`${certain ? '' : '≈ '}${is}`, reason, change, opens && `opens ${write(opens)}`].filter(Boolean).join(' | ');
}

test.each([
  ['2026-12-23T10:00Z', 'before | ends before 2026-12-23T14:30 | opens 2026-12-23T14:30'],
  ['2026-12-23T14:30Z', 'open | ends main 2026-12-23T21:00'],
  ['2026-12-23T21:00Z', 'after | ends after 2026-12-24T01:00 | opens 2026-12-24T14:30'],
  ['2026-12-24T03:00Z', 'closed | begins before 2026-12-24T09:00 | opens 2026-12-24T14:30'],
  ['2026-12-24T23:00Z', 'closed | Christmas Eve | begins before 2026-12-28T09:00 | opens 2026-12-28T14:30'],
  ['2026-12-25T15:00Z', 'closed | Christmas | begins before 2026-12-28T09:00 | opens 2026-12-28T14:30'],
  ['2026-12-26T15:00Z', 'closed | begins before 2026-12-28T09:00 | opens 2026-12-28T14:30'],
])('a share at %s', (time, state) => expect(at(time, HOURS.shares)).toBe(state));

test.each<[string, MarketHours, string, string]>([
  [
    'a future on the evening before a holiday',
    HOURS.futures,
    '2026-12-25T00:00Z',
    'closed | Christmas | begins main ≈ | opens',
  ],
  ['a currency pair in the middle of a week', HOURS.forex, '2026-12-22T12:00Z', 'open | ends main 2026-12-24T22:00'],
  [
    'the break of a day',
    HOURS.tokyo,
    '2026-12-21T03:00Z',
    'break | begins main 2026-12-21T03:30 | opens 2026-12-21T03:30',
  ],
  ['a market that never closes', HOURS.coins, '2026-12-25T12:00Z', 'open'],
])('%s', (_, hours, time, state) => {
  if (state.endsWith('opens')) {
    return expect(at(time, hours)).toMatch(/^closed \| Christmas \| begins main 2026-12-27T23:00/);
  }
  expect(at(time, hours)).toBe(state);
});

describe('"open" without a doubt needs all of it', () => {
  const OPEN = '2026-12-23T15:00Z';
  const { exceptions: _, ...noHolidays } = HOURS.shares;
  test.each<[string, Partial<Known>, MarketHours?]>([
    ['no word about halts', { status: undefined }],
    ['an old answer, or a lost connection', { isFresh: false }],
    ['hours of the datafeed only', { isSure: false }],
    ['nobody told the holidays', {}, noHolidays],
    ['an "open" of yesterday', { status: { state: 'open', until: Date.parse(OPEN) - 1 } }],
  ])('%s', (_, known, hours = HOURS.shares) => expect(at(OPEN, hours, known)).toMatch(/^≈ open/));

  test('a datafeed that is closed meanwhile', () => {
    const feed = sessionsOf(readHours({ week: { wed: ['09:30-12:00'] } }), ZONE);
    const times = marketTimes(HOURS.shares, ZONE, true, feed);
    expect(at(OPEN, null, { times })).toMatch(/^≈ open/);
    const around = sessionsOf(readHours({ week: { wed: ['04:00-12:00', '12:00-20:00'] } }), ZONE);
    expect(at(OPEN, null, { times: marketTimes(HOURS.shares, ZONE, true, around) })).toMatch(/^open/);
  });

  test('a datafeed without bars before and after the main hours says nothing against them', () => {
    const feed = sessionsOf(readHours({ week: { wed: ['09:30-16:00'] } }), ZONE);
    expect(at(OPEN, null, { times: marketTimes(HOURS.shares, ZONE, true, feed) })).toMatch(/^open/);
  });

  test('all of it is there', () => expect(at(OPEN, HOURS.shares)).toMatch(/^open/));
});

test('nobody told the hours', () => expect(at('2026-12-23T15:00Z', null)).toBe('≈ unknown'));

test('after the last holiday that is told every day is in doubt', () => {
  expect(at('2027-01-02T15:00Z', HOURS.shares)).toBe(
    'closed | begins before ≈ 2027-01-04T09:00 | opens ≈ 2027-01-04T14:30',
  );
});

test('what the source says about now counts more than its hours', () => {
  const [open, night] = ['2026-12-23T15:00Z', '2026-12-24T03:00Z'];
  const say = (time: string, status: Known['status'], more = {}) => at(time, HOURS.shares, { status, ...more });
  const back = Date.parse('2026-12-23T16:00Z');
  expect(say(open, { state: 'halted', reason: 'News pending', back })).toBe(
    'halted | News pending | back 2026-12-23T16:00',
  );
  // Its time has passed, and nobody has said that it is over.
  expect(say('2026-12-23T17:00Z', { state: 'halted', back })).toBe('halted');
  expect(say(night, { state: 'closed', reason: 'Storm' })).toBe('closed | Storm');
  const until = Date.parse(night) + 60_000;
  expect(say(night, { state: 'open', until })).toBe('open');
  expect(say(night, { state: 'open', until, closes: until + 1 }, { isFresh: false })).toBe(
    '≈ open | ends main ≈ 2026-12-24T03:01',
  );
  expect(say(open, { state: 'open', until: Date.parse(open) + 1 })).toBe('open | ends main 2026-12-23T21:00');
});

test('the trading day of a moment', () => {
  const day = (time: string, hours: MarketHours) =>
    new Date(timesOf(hours).dayOf(Date.parse(time))).toISOString().slice(0, 10);
  expect(day('2026-12-23T15:00Z', HOURS.shares)).toBe('2026-12-23');
  expect(day('2026-12-24T04:59Z', HOURS.shares)).toBe('2026-12-23');
  expect(day('2026-12-22T06:00Z', { week: { mon: ['20:00-26:00'] } })).toBe('2026-12-21');
  // Sunday, before 18:00 in New York and from then on.
  expect(day('2026-12-20T22:59Z', HOURS.futures)).toBe('2026-12-20');
  expect(day('2026-12-20T23:00Z', HOURS.futures)).toBe('2026-12-21');
});

test.each<[unknown, string | null]>([
  [HOURS.shares, null],
  [HOURS.coins, null],
  [{ week: { mon: { before: ['04:00-09:30'] } } }, 'week.mon has no "main"'],
  [
    { week: { mon: { main: ['09:30-16:00'], after: ['15:00-20:00'] } } },
    'week.mon has "15:00-20:00" over another phase',
  ],
  [{ week: { mon: { main: ['9'] } } }, 'week.mon.main has "9", expected a session like "09:30-16:00"'],
  [
    { week: { mon: ['09:30-16:00'] }, exceptions: { '2026-12-25': { name: 5, main: [] } } },
    'exceptions.2026-12-25.name is no text',
  ],
  [{ week: { mon: ['09:30-16:00'] }, timezone: 'Mars' }, 'unknown timezone "Mars"'],
  [{ week: { mon: ['09:30-16:00'] }, timezone: 5 }, 'unknown timezone "5"'],
  [{ week: { mon: ['09:30-16:00'] }, timezone: undefined }, null],
  [{ week: { mon: ['09:30-16:00'] }, timezone: 'Europe/Warsaw' }, null],
  [{ week: { mon: ['09:30-16:00'] }, exceptions: { '2026-12-25': { name: undefined, main: [] } } }, null],
  [{ week: { mon: { main: [] } } }, 'week has no session'],
])('what is wrong with %j', (hours, flaw) => expect(checkMarketHours(hours)).toBe(flaw));

test('the time between an early session and the main one is no break', () => {
  const hours: MarketHours = { week: { wed: { before: ['04:00-08:00'], main: ['09:30-16:00'] } }, exceptions: {} };
  expect(at('2026-12-23T14:00Z', hours)).toBe('closed | begins main 2026-12-23T14:30 | opens 2026-12-23T14:30');
  // After the last main session the evening is none either.
  const evening: MarketHours = { week: { wed: { main: ['09:30-16:00'], after: ['17:00-20:00'] } }, exceptions: {} };
  expect(at('2026-12-23T21:30Z', evening)).toMatch(/^closed/);
});

test('an "open" of now with hours that are old says when it ends, but not for sure', () => {
  const [open, until] = ['2026-12-23T15:00Z', Date.parse('2026-12-23T15:05Z')];
  expect(at(open, HOURS.shares, { status: { state: 'open', until }, isFresh: false, isStatusFresh: true })).toBe(
    'open | ends main ≈ 2026-12-23T21:00',
  );
  // Its end has passed, and nobody has told another one.
  expect(at(open, HOURS.shares, { status: { state: 'open', until, closes: Date.parse(open) } })).toBe('open');
  // Before the hours begin: that is no end of what is on now.
  expect(at('2026-12-23T10:00Z', HOURS.shares, { status: { state: 'open', until } })).toBe('open');
});

test('the name of a closed day is there while its usual hours would be on, and all of its date', () => {
  const name = (time: string, hours: MarketHours) => timesOf(hours).nameAt(Date.parse(time));
  // The hours of Friday begin on Thursday evening.
  expect(
    ['2026-12-24T22:59Z', '2026-12-24T23:00Z', '2026-12-25T21:59Z', '2026-12-26T04:59Z', '2026-12-26T05:00Z'].map(
      (time) => name(time, HOURS.futures),
    ),
  ).toEqual([null, 'Christmas', 'Christmas', 'Christmas', null]);
  expect(name('2026-12-21T15:00Z', HOURS.shares)).toBeNull();
});
