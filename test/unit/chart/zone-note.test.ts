import { expect, it } from 'vitest';
import { zoneNote } from '../../../src/chart/zone-note.ts';

const NEW_YORK = 'America/New_York';

it.each([
  [undefined, 'UTC', NEW_YORK, 'UTC'],
  ['UTC', undefined, NEW_YORK, 'New York'],
  ['UTC', NEW_YORK, undefined, 'New York'],
  [undefined, 'America/Argentina/Buenos_Aires', 'UTC', 'Buenos Aires'],
  [undefined, 'Etc/GMT+5', 'UTC', 'Etc/GMT+5'],
])('page %s, shown %s, exchange %s: "%s"', (page, shown, exchange, word) => {
  expect(zoneNote(page, shown, exchange)).toBe(word);
});

it.each([
  [undefined, undefined, NEW_YORK],
  ['UTC', 'UTC', NEW_YORK],
  [undefined, NEW_YORK, NEW_YORK],
  [NEW_YORK, undefined, NEW_YORK],
  // The symbol is not known yet.
  [undefined, 'UTC', undefined],
  ['UTC', undefined, undefined],
])('page %s, shown %s, exchange %s: no word', (page, shown, exchange) => {
  expect(zoneNote(page, shown, exchange)).toBe(null);
});
