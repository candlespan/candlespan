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
