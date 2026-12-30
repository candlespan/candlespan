import type { SymbolMatch } from '../../src/symbol-search.ts';

/** Four matches from two exchanges, with a description each. */
export const FOUND: SymbolMatch[] = [
  { symbol: 'NASDAQ:AAPL', name: 'AAPL', description: 'Apple Inc.', exchange: 'NASDAQ' },
  { symbol: 'XETRA:AAPL', name: 'AAPL', description: 'Apple Inc.', exchange: 'XETRA' },
  { symbol: 'NASDAQ:AAL', name: 'AAL', description: 'American Airlines Group', exchange: 'NASDAQ' },
  { symbol: 'NASDAQ:AAOI', name: 'AAOI', description: 'Applied Optoelectronics', exchange: 'NASDAQ' },
];
