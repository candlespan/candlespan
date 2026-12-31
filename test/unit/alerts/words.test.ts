import { expect, test } from 'vitest';
import { readAlert } from '../../../src/alerts/read.ts';
import { coverageText, crossingText, firedText, firedTitle, priceText, reasonText } from '../../../src/alerts/words.ts';
import { translate } from '../../../src/text.ts';
import { alertAt } from '../../helpers/some-alerts.ts';

const words = {
  text: (each: string, values = {}) => translate(undefined, each, values),
  locale: 'en-US',
  timezone: 'America/New_York',
};

test('an alert that has fired says its symbol and its price, and when and at which price it was seen', () => {
  expect(firedTitle('ACME', readAlert(alertAt(103)), 0.05, words)).toBe('ACME reached 103.00');
  expect(firedText({ price: 103.2, time: Date.UTC(2026, 11, 28, 14, 6, 12) }, 0.05, words)).toBe(
    'At 103.20, Dec 28, 2026, 09:06:12 EST',
  );
});

test('a price has all of its digits, and none of the float error', () => {
  expect(
    [
      [103, 0.01],
      [103.125, 0.01],
      [0.1 + 0.2, 0.01],
      [103.5, undefined],
      [65432.123456, 0.01],
      [1234567.891, undefined],
    ].map(([price, step]) => priceText(price!, step, words)),
  ).toEqual(['103.00', '103.125', '0.30', '103.5', '65,432.123456', '1,234,567.891']);
});

test('a trader reads which way the price has to go', () => {
  expect((['reaches', 'up', 'down'] as const).map((when) => crossingText(when, words))).toEqual([
    'Reaches',
    'Crosses up',
    'Crosses down',
  ]);
});

test('each reason why an alert waits has words of its own, and without one there are none', () => {
  const said = (['check', 'unsure', 'failing', 'unsaved', 'missed', 'waiting', 'elsewhere', null] as const).map(
    (reason) => reasonText(reason, words),
  );
  expect(coverageText(words)).toBe('Only while this page is open and shows this symbol. Prices can be missed.');
  expect(said).toEqual([
    'Prices have changed since. Check the price',
    'Cannot be compared with the prices of then. Check the price',
    'Not watched: no prices come. Trying again',
    'Has reached its price, but this cannot be saved. Trying again',
    'The price was there while nobody watched. Waits for the next time',
    'Waiting for prices',
    'Open this chart to watch here',
    null,
  ]);
});
