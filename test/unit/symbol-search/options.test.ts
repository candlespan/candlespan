import { expect, test } from 'vitest';
import { symbolSearch, type SymbolSearchOptions } from '../../../src/symbol-search.ts';
import { DEFAULTS, withOptions } from '../../../src/symbol-search/options.ts';

const search = async () => [];

test('the defaults, and undefined stands for them', () => {
  const expected = { search, delay: 250, limit: 50, placeholder: 'Search symbols', place: 'top', controls: true };
  expect(withOptions(DEFAULTS, { search })).toEqual(expected);
  expect(withOptions(DEFAULTS, { search, delay: undefined, limit: undefined, placeholder: undefined })).toEqual(
    expected,
  );
});

test('a change keeps the rest', () => {
  const current = withOptions(DEFAULTS, { search, limit: 5 });
  const other = async () => [];
  expect(withOptions(current, { delay: 0 })).toEqual({ ...current, delay: 0 });
  expect(withOptions(current, { search: other, placeholder: '' })).toEqual({
    ...current,
    search: other,
    placeholder: '',
  });
  expect(current).toEqual({
    search,
    delay: 250,
    limit: 5,
    placeholder: 'Search symbols',
    place: 'top',
    controls: true,
  });
});

test('an instance keeps what it has from its class', () => {
  class Server {
    async search() {
      return [];
    }
  }
  expect(withOptions(DEFAULTS, new Server()).search).toBe(Server.prototype.search);
});

test('undefined in a change puts an option back to its default, and `search` has none', () => {
  const current = { search, delay: 0, limit: 5, placeholder: 'ISIN', place: 'top', controls: true } as const;
  expect(withOptions(current, { delay: undefined, placeholder: undefined })).toEqual({ ...DEFAULTS, search, limit: 5 });
  expect(withOptions(current, { limit: undefined })).toEqual({ ...current, limit: 50 });
  expect(() => withOptions(current, { search: undefined })).toThrow('"search" must be a function, got undefined');
});

for (const [options, message] of [
  [null, 'options must be an object'],
  [undefined, 'options must be an object'],
  [{}, '"search" must be a function, got undefined'],
  [{ search: 'AAPL' }, '"search" must be a function, got string'],
  [{ search, serach: 1 }, 'unknown option "serach"'],
  [{ search, delay: '250' }, '"delay" must be a number, got string'],
  [{ search, delay: -1 }, '"delay" must be from 0 to 2147483647, got -1'],
  [{ search, delay: 2 ** 31 }, '"delay" must be from 0 to 2147483647, got 2147483648'],
  [{ search, delay: NaN }, '"delay" must be from 0 to 2147483647, got NaN'],
  [{ search, limit: '5' }, '"limit" must be a whole number above 0, got 5'],
  [{ search, limit: 0 }, '"limit" must be a whole number above 0, got 0'],
  [{ search, limit: 2.5 }, '"limit" must be a whole number above 0, got 2.5'],
  [{ search, limit: Infinity }, '"limit" must be a whole number above 0, got Infinity'],
  [{ search, placeholder: 5 }, '"placeholder" must be a string, got number'],
  [{ search, controls: 0 }, '"controls" must be a boolean, got number'],
] as [SymbolSearchOptions, string][]) {
  test(`symbolSearch: ${message}`, () => {
    expect(() => symbolSearch(options)).toThrow(`symbolSearch: ${message}`);
  });
}

test('the longest delay of a timer and a limit of 1 are allowed, and no document is needed to make a module', () => {
  expect(symbolSearch({ search, delay: 2 ** 31 - 1, limit: 1 })).toMatchObject({ name: 'symbolSearch' });
});
