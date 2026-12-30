import { expect, test } from 'vitest';
import { marketInfo } from '../../../src/market-info.ts';
import { settingsWith } from '../../../src/market-info/options.ts';

const source = { info: () => ({}) };

test.each<[object, string]>([
  [{ source: undefined }, '"source" must be an object with an "info" method'],
  [{ source: {} }, '"source" must be an object with an "info" method'],
  [{ place: 'top' }, '"place" must be "side" or an element of the page'],
  [{ controls: 1 }, '"controls" must be true or false'],
  [{ notice: 'no' }, '"notice" must be true or false'],
  [{ without: ['Price step'] }, '"without" must be a list of state, hours, base, currency, step'],
  [{ pinned: 5 }, '"pinned" must be a text or an element of the page'],
  [{ again: -1 }, '"again" must be a number of milliseconds, got -1'],
  [{ onLink: true }, '"onLink" must be a function'],
  [{ clock: {} }, '"clock" must have "now" and "after"'],
  [{ open: true }, 'unknown option "open"'],
])('%o is a TypeError', (options, message) => {
  expect(() => marketInfo({ source, ...options })).toThrow(new TypeError(`marketInfo: ${message}`));
});

test('undefined is the default, and what is missing stays', () => {
  const settings = settingsWith({ source, controls: false, again: 5 }, { again: undefined });
  expect(settings).toMatchObject({ source, place: 'side', controls: false, notice: true, without: [], again: 300_000 });
});
