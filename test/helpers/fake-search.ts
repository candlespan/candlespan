import type { SymbolMatch, SymbolSearch } from '../../src/symbol-search.ts';

/** A request that waits until the test answers it. */
export interface Asked {
  text: string;
  signal: AbortSignal;
  answer(matches: SymbolMatch[]): void;
  fail(error: unknown): void;
}

/** A server that is asked for symbols. No Node imports here: a browser test page imports this file. */
export function fakeSearch(): { asked: Asked[]; search: SymbolSearch } {
  const asked: Asked[] = [];
  const search: SymbolSearch = (text, signal) =>
    new Promise((answer, fail) => void asked.push({ text, signal, answer, fail }));
  return { asked, search };
}
