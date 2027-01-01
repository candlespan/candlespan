import { expect, test } from 'vitest';
import { copySymbol } from '../../../src/data/symbol.ts';
import type { SymbolInfo } from '../../../src/types.ts';

const symbol: SymbolInfo = { id: 'ACME', name: 'Acme', tickSize: 0.01, timezone: 'UTC', intervals: ['1h'] };

test('the hours of a symbol are a copy that nobody can change', () => {
  const sessions = ['09:30-16:00'];
  const { hours } = copySymbol({ ...symbol, hours: { week: { mon: sessions } } });
  sessions.push('18:00-19:00');
  expect(hours).toEqual({ week: { mon: ['09:30-16:00'] } });
  expect(Object.isFrozen((hours as { week: { mon: string[] } }).week.mon)).toBe(true);
});

test.each([undefined, null, () => {}, 5n])('without hours it has the fields it had: %s', (hours) => {
  expect(copySymbol({ ...symbol, hours } as SymbolInfo)).toStrictEqual(symbol);
});

test.each([0, false, null, '', undefined])('prices that come at once are not delayed: %s', (delayed) => {
  expect(copySymbol({ ...symbol, delayed } as SymbolInfo)).toStrictEqual(symbol);
});

test.each([900_000, true, 'end-of-day'] as const)('a delay goes on to the chart and the page: %s', (delayed) => {
  expect(copySymbol({ ...symbol, delayed }).delayed).toBe(delayed);
});

test.each([NaN, Infinity, -1, '15 min', {}])('a delay that nobody can read is still one: %s', (delayed) => {
  expect(copySymbol({ ...symbol, delayed } as SymbolInfo).delayed).toBe(true);
});
