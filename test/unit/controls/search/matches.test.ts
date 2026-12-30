import { describe, expect, test } from 'vitest';
import { readMatches, twinsIn, typedOut } from '../../../../src/controls/search/matches.ts';

test('keeps the four texts of a match, as copies', () => {
  const answer = [{ symbol: 'NASDAQ:AAPL', name: 'AAPL', description: 'Apple Inc.', exchange: 'NASDAQ', price: 5 }];
  const { matches, problem } = readMatches(answer);
  expect(matches).toEqual([{ symbol: 'NASDAQ:AAPL', name: 'AAPL', description: 'Apple Inc.', exchange: 'NASDAQ' }]);
  expect(problem).toBe('');
  // What the trader picks is what was on the screen, whatever the page does with its list meanwhile.
  answer[0]!.symbol = 'MSFT';
  expect(matches[0]!.symbol).toBe('NASDAQ:AAPL');
});

test('without a name the symbol is shown, and what is no text or empty is not there', () => {
  const answer = [{ symbol: 'A' }, { symbol: 'B', name: '', description: null, exchange: 5 }];
  expect(readMatches(answer).matches).toStrictEqual([
    { symbol: 'A', name: 'A', description: '', exchange: '' },
    { symbol: 'B', name: 'B', description: '', exchange: '' },
  ]);
});

test('items without a symbol are left out and counted', () => {
  const { matches, problem } = readMatches([{ name: 'a' }, null, { symbol: '' }, { symbol: 'B' }, 'C', { symbol: 7 }]);
  expect(matches.map(({ symbol }) => symbol)).toEqual(['B']);
  expect(problem).toBe('5 of 6 matches have no "symbol"');
});

const aapl = { symbol: 'AAPL', name: 'AAPL', exchange: 'NASDAQ', description: 'Apple Inc.' };

test('one symbol for matches that differ is left out: whoever picks one could get the other', () => {
  // The last one has the same letters, in other places.
  const others = [
    { exchange: 'XETRA' },
    { name: 'APC' },
    { description: 'Apple CFD' },
    { name: 'AAPLNASDAQ', exchange: '' },
  ];
  for (const other of others) {
    const { matches, problem } = readMatches([aapl, { symbol: 'MSFT' }, { ...aapl, ...other }]);
    expect(matches.map(({ symbol }) => symbol)).toEqual(['MSFT']);
    expect(problem).toBe('different matches have the same "symbol": "AAPL"');
  }
  const pair = (symbol: string) => [
    { symbol, exchange: 'NASDAQ' },
    { symbol, exchange: 'XETRA' },
  ];
  expect(readMatches([...['A', 'B', 'C'].flatMap(pair), aapl]).problem).toBe(
    'different matches have the same "symbol": "A", "B", "C"',
  );
  // Some answers have hundreds of them.
  const twice = Array.from({ length: 10 }, (_, i) => ({ symbol: `S${i % 5}`, exchange: `E${i}` }));
  expect(readMatches([...twice, { symbol: 'MSFT' }, null]).problem).toBe(
    '1 of 12 matches have no "symbol"; different matches have the same "symbol": "S0", "S1", "S2", ...',
  );
});

test('the same match twice is shown once, where it came first', () => {
  const { matches, problem } = readMatches([aapl, { symbol: 'MSFT' }, { ...aapl, price: 5 }]);
  expect(matches.map(({ symbol }) => symbol)).toEqual(['AAPL', 'MSFT']);
  expect(problem).toBe('');
});

test('no matches are an answer', () => {
  expect(readMatches([])).toEqual({ matches: [], problem: '' });
});

test('no list, or one of which nothing can be shown, is a failed search', () => {
  for (const answer of [undefined, null, 'AAPL', { items: [] }]) {
    expect(() => readMatches(answer)).toThrow(new TypeError('The answer of "search" is no list'));
  }
  // "No symbols found" would not be true.
  expect(() => readMatches([{ name: 'a' }])).toThrow(new TypeError('1 of 1 matches have no "symbol"'));
  expect(() => readMatches([aapl, { ...aapl, exchange: 'XETRA' }])).toThrow(
    new TypeError('different matches have the same "symbol": "AAPL"'),
  );
});

test('matches that look the same are known, also in a very long list', () => {
  const { matches } = readMatches([
    { symbol: 'US:A', name: 'A' },
    { symbol: 'DE:A', name: 'A' },
    { symbol: 'FR:A', name: 'A', exchange: 'Paris' },
  ]);
  expect(matches.map(twinsIn(matches))).toEqual([true, true, false]);
  const many = Array.from({ length: 50_000 }, (_, i) => ({
    symbol: `S${i}`,
    name: `S${i}`,
    exchange: '',
    description: '',
  }));
  const start = performance.now();
  expect(many.some(twinsIn(many))).toBe(false);
  // Comparing each one with all the others takes many seconds.
  expect(performance.now() - start).toBeLessThan(2000);
});

describe('matches of several datafeeds', () => {
  const [stocks, coins] = [
    { symbol: 'ABC', datafeed: 'stocks' },
    { symbol: 'ABC', datafeed: 'coins' },
  ];
  const flawOf = (_: string, datafeed: string | undefined) => (datafeed === undefined ? 'no datafeed' : null);

  test('without flawOf a datafeed is not read', () => {
    expect(readMatches([stocks, coins])).toStrictEqual({
      matches: [{ symbol: 'ABC', name: 'ABC', description: '', exchange: '' }],
      problem: '',
    });
  });

  test('without flawOf, two companies with one symbol are in doubt', () => {
    const answer = [{ ...stocks, description: 'ABC Inc.' }, { ...coins, description: 'ABC Coin' }, { symbol: 'SPX' }];
    const { matches, problem } = readMatches(answer);
    expect(matches.map(({ symbol }) => symbol)).toEqual(['SPX']);
    expect(problem).toBe('different matches have the same "symbol": "ABC"');
    expect(readMatches(answer.slice(0, 2), () => null)).toMatchObject({
      matches: [{ description: 'ABC Inc.' }, { description: 'ABC Coin' }],
      problem: '',
    });
  });

  test('with it, the same symbol of two datafeeds are two that look the same', () => {
    const { matches } = readMatches([stocks, coins, stocks], flawOf);
    expect(matches.map(({ datafeed }) => datafeed)).toEqual(['stocks', 'coins']);
    expect(matches.map(twinsIn(matches))).toEqual([true, true]);
  });

  test('two that differ and have both the same are in doubt', () => {
    expect(readMatches([stocks, { ...stocks, name: 'X' }, coins], flawOf)).toMatchObject({
      matches: [{ datafeed: 'coins' }],
      problem: 'different matches have the same "symbol": "ABC"',
    });
  });

  test('one with a flaw is left out, and the problem has it, but not hundreds of them', () => {
    expect(readMatches([{ symbol: 'X' }, stocks], flawOf)).toMatchObject({
      matches: [{ symbol: 'ABC' }],
      problem: 'no datafeed',
    });
    const flaws = Array.from({ length: 5 }, (_, i) => ({ symbol: `S${i}` }));
    expect(readMatches([...flaws, stocks], (symbol, datafeed) => (datafeed ? null : symbol)).problem).toBe(
      'S0, S1, S2, ...',
    );
  });

  test('only such: it throws, because "No symbols found" would be wrong', () => {
    expect(() => readMatches([{ symbol: 'X' }], flawOf)).toThrow(new TypeError('no datafeed'));
    expect(readMatches([], flawOf)).toEqual({ matches: [], problem: '' });
  });

  test('a datafeed that is no text, or an empty one, is none', () => {
    const asked: unknown[] = [];
    readMatches(
      [
        { symbol: 'A', datafeed: 5 },
        { symbol: 'B', datafeed: '' },
      ],
      (_, datafeed) => (asked.push(datafeed), null),
    );
    expect(asked).toEqual([undefined, undefined]);
  });
});

test('typed out: the whole symbol or name, in any case, and only one', () => {
  const { matches } = readMatches([
    { symbol: 'NASDAQ:AAPL', name: 'AAPL' },
    { symbol: 'XETRA:AAPL', name: 'AAPL' },
    { symbol: 'NASDAQ:MSFT', name: 'MSFT' },
    { symbol: 'MSFTX' },
  ]);
  expect(['msft', 'xetra:aapl', 'aapl', 'msf', ''].map((text) => typedOut(text, matches)?.symbol)).toEqual([
    'NASDAQ:MSFT',
    'XETRA:AAPL',
    undefined,
    undefined,
    undefined,
  ]);
});
