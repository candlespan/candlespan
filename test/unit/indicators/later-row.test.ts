import { expect, test } from 'vitest';
import { pl } from '../../helpers/pl.ts';
import { laterRow, shownText } from '../../../src/indicators/later-row.ts';
import type { LaterReading } from '../../../src/indicators/values-later.ts';
import { translate } from '../../../src/text.ts';

/** The newest bar has the index 4, and the last run went to `newest`. */
const rowOf = (
  reading: Partial<LaterReading>,
  { index = 4, runs = 'price' as 'close' | 'price', polish = false } = {},
) =>
  laterRow(
    {
      values: null,
      says: { is: 'nothing' },
      newest: 4,
      unconfirmed: -1,
      look: 'full',
      press: null,
      changed: false,
      ...reading,
    },
    index,
    4,
    runs,
    (english, values) => translate(polish ? pl : undefined, english, values),
  );

const text = { text: 'Without the trades of {day}', values: { day: 'today' } };

test.each<[LaterReading['says'] | 'too slow', kind: string, english: string, polish: string]>([
  ['too slow', 'quiet', 'too slow for every price', 'za wolny, by nadążyć za każdą ceną'],
  [{ is: 'note', text }, 'quiet', 'Without the trades of today', 'Without the trades of today'],
  [{ is: 'calculating' }, 'quiet', 'calculating', 'obliczanie'],
  [{ is: 'loading older' }, 'quiet', 'loading older bars', 'ładowanie starszych świec'],
  [
    { is: 'too much' },
    'error',
    'needs more history than this page allows',
    'potrzebuje dłuższej historii, niż pozwala ta strona',
  ],
  [{ is: 'problem', text }, 'error', 'Without the trades of today', 'Without the trades of today'],
  [{ is: 'failed' }, 'error', 'gave no usable answer', 'nie dał użytecznej odpowiedzi'],
])('%o: %s, there without a legend too', (says, kind, english, polish) => {
  const reading = says === 'too slow' ? { look: says } : { says };
  expect(rowOf(reading)).toMatchObject({ note: { text: english, kind }, always: true });
  expect(rowOf(reading, { polish: true }).note!.text).toBe(polish);
});

test('nothing to say: no note, and no row without a legend', () => {
  expect(rowOf({})).toEqual({ values: null, at: 4, late: false, note: undefined, always: false, press: null });
});

test('close: each look at the last bar', () => {
  const at = (reading: Partial<LaterReading>) => rowOf({ newest: 3, ...reading }, { runs: 'close' });
  const note = { text: 'at the last close', kind: 'quiet' };
  expect(at({})).toMatchObject({ at: 3, late: false, note, always: false });
  expect(at({ look: 'late' })).toMatchObject({ at: 3, late: true, note: undefined });
  expect(at({ look: 'none' })).toMatchObject({ at: -1, late: false, note: undefined });
  expect(at({ look: 'too slow' })).toMatchObject({
    at: -1,
    late: false,
    note: { text: 'too slow for every price' },
    always: true,
  });
  expect(at({ newest: -1 })).toMatchObject({ at: -1, note: undefined });
  // It is closed itself, and has its value.
  expect(at({ newest: 4 })).toMatchObject({ at: 4, late: false, note: undefined });
});

test('close: the crosshair on an older bar has no note and is not late', () => {
  for (const look of ['full', 'late', 'none'] as const) {
    expect(rowOf({ newest: 3, look }, { runs: 'close', index: 2 })).toMatchObject({
      at: 2,
      late: false,
      note: undefined,
    });
  }
});

test('price: a bar that has just begun has a dash, never the value of the one before', () => {
  expect(rowOf({ newest: 3 })).toMatchObject({ at: 4, late: false, note: undefined });
  expect(rowOf({ newest: 3, look: 'late' })).toMatchObject({ at: 4, late: false });
  expect(rowOf({ look: 'late' })).toMatchObject({ at: 4, late: true });
});

test('several notes are one text, in the order of what matters', () => {
  expect(rowOf({ look: 'too slow', says: { is: 'note', text } }).note!.text).toBe(
    'too slow for every price, Without the trades of today',
  );
  const says = [{ is: 'note', text }, { is: 'loading older' }] as const;
  const notes = says.map((each) => rowOf({ newest: 3, says: each }, { runs: 'close' }));
  expect(notes.map(({ note }) => note!.text)).toEqual([
    'Without the trades of today, at the last close',
    'at the last close, loading older bars',
  ]);
  expect(notes.map(({ always }) => always)).toEqual([true, true]);
});

test('older bars have changed a value: a quiet note behind that of the answer', () => {
  expect(rowOf({ changed: true, says: { is: 'note', text } })).toMatchObject({
    note: { text: 'Without the trades of today, values have changed with older bars', kind: 'quiet' },
    always: true,
  });
});

test('a text of 5,000 characters is cut to 200', () => {
  const long = shownText((english) => english, { text: 'x'.repeat(5000) });
  expect([long.length, long.at(-1)]).toEqual([200, '…']);
  expect(shownText((english) => english, { text: 'x'.repeat(200) })).toBe('x'.repeat(200));
});
