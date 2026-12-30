import { quote } from '../../../src/quote.ts';

export const lastPrice = quote({ since: () => Promise.resolve({ price: 1, day: '2026-12-23' }) });
