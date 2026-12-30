// What of an answer can be used. Only the part that cannot is missing, and it is named.
import { expect, test } from 'vitest';
import { readInfo } from '../../../src/market-info/read-info.ts';

function read(raw: unknown, isAnyLink = false) {
  const flaws: string[] = [];
  return { info: readInfo(raw, isAnyLink, (reason) => void flaws.push(reason)), flaws };
}

test('a time that no calendar has is none: it could not be written on the chart', () => {
  // Nanoseconds.
  const wrong = 1.79e18;
  expect(read({ status: { state: 'halted', back: wrong } })).toEqual({
    info: { status: { state: 'halted' } },
    flaws: ['"status.back" is no time in milliseconds'],
  });
  expect(read({ status: { state: 'open', until: 5, closes: wrong } })).toEqual({
    info: { status: { state: 'open', until: 5 } },
    flaws: ['"status.closes" is no time in milliseconds'],
  });
  // As "until somebody says something else".
  expect(read({ status: { state: 'open', until: Number.MAX_SAFE_INTEGER } }).flaws).toEqual([]);
});

test('everything that is right comes through as it was told', () => {
  const day = new Date('2027-01-05T15:00Z');
  const given = {
    description: 'Acme',
    exchange: 'Northgate',
    kind: 'Share',
    base: 'EUR',
    hours: '24/7',
    status: { state: 'open', until: 1000, closes: 900, reason: 'Late session' },
    groups: [
      {
        title: 'Costs',
        text: 'Per share',
        rows: [
          { label: 'Margin', value: 20, unit: '%', detail: 'By day', link: 'https://broker.example/margin' },
          { label: 'Price step', value: '0.01', replaces: 'step' },
          { label: 'Base', value: null, replaces: 'base', link: 'HTTP://broker.example' },
          { label: 'Money', value: day, replaces: 'currency' },
          { label: 'Expires', value: { day: '2027-02-12' } },
        ],
      },
      { title: 'Nothing yet' },
    ],
  };
  const { info, flaws } = read(given);
  expect(flaws).toEqual([]);
  expect(info).toEqual({ ...given, groups: [given.groups[0], { title: 'Nothing yet', rows: [] }] });
  // What the page changes in it later changes nothing here.
  expect(info!.groups![0]!.rows![3]!.value).not.toBe(day);
});

test('what was not told is not there, and null is a word of its own', () => {
  expect(read({})).toEqual({ info: {}, flaws: [] });
  expect('status' in read({}).info!).toBe(false);
  expect(read({ status: null, groups: null, exchange: null, hours: null })).toEqual({
    info: { status: null },
    flaws: [],
  });
  expect(read({ status: { state: 'closed', reason: null, back: null } })).toEqual({
    info: { status: { state: 'closed' } },
    flaws: [],
  });
  expect(read({ status: { state: 'closed', back: 7, reason: 'Storm' } }).info).toEqual({
    status: { state: 'closed', back: 7, reason: 'Storm' },
  });
});

test.each<[unknown, string]>([
  ['open', 'expected an object with what is known, got open'],
  [{ exchange: '  ' }, '"exchange" is no text'],
  [{ groups: {} }, '"groups" is no list'],
  [{ groups: [{ title: 5 }] }, '"groups[0].title" is no text'],
  [{ groups: [{ text: 5 }] }, '"groups[0].text" is no text'],
  [{ groups: [{ rows: {} }] }, '"groups[0].rows" is no list'],
  [
    { groups: [{ rows: [{ label: 'A', value: 1, replaces: 'price' }] }] },
    '"groups[0].rows[0].replaces" is no row of ours',
  ],
  [{ groups: [{ rows: [{ label: 'A', value: 1, unit: 5 }] }] }, '"groups[0].rows[0].unit" is no text'],
  [{ groups: [{ rows: [{ label: 'A', value: 1, detail: 5 }] }] }, '"groups[0].rows[0].detail" is no text'],
  [{ groups: [{ rows: [{ label: 'A', value: 1, link: 5 }] }] }, '"groups[0].rows[0].link" is no text'],
  [
    { groups: [{ rows: [{ label: 'A', value: 1, link: ' https://a.example' }] }] },
    '"groups[0].rows[0].link" must begin with https: or http:, got " https://a.example"',
  ],
  [{ groups: [{ rows: [{ label: 'A' }] }] }, '"groups[0].rows[0].value" is no text, number, date or null'],
  [
    { groups: [{ rows: [{ label: 'A', value: new Date(NaN) }] }] },
    '"groups[0].rows[0].value" is no text, number, date or null',
  ],
  [{ groups: [{ rows: [{ label: 'A', value: {} }] }] }, '"groups[0].rows[0].value" is no text, number, date or null'],
  [{ groups: [{ rows: [{ label: 'A', value: true }] }] }, '"groups[0].rows[0].value" is no text, number, date or null'],
  [{ status: 'halted' }, '"status.state" must be "open", "halted" or "closed"'],
  [{ status: { state: 'paused' } }, '"status.state" must be "open", "halted" or "closed"'],
  [{ status: { state: 'open', until: '15:00' } }, '"status.until" has to say how long "open" counts'],
  [{ status: { state: 'halted', back: '15:00' } }, '"status.back" is no time in milliseconds'],
  [{ status: { state: 'halted', reason: 5 } }, '"status.reason" is no text'],
])('%j is named', (raw, flaw) => expect(read(raw).flaws).toEqual([flaw]));

test('a page that opens links itself can have any', () => {
  const raw = { groups: [{ rows: [{ label: 'A', value: 1, link: 'broker:margin' }] }] };
  expect(read(raw, true)).toMatchObject({ flaws: [], info: raw });
});
