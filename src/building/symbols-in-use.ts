import type { SymbolInfo } from '../types.ts';

export interface SymbolsInUse<Found> {
  add(info: SymbolInfo, found: Found): void;
  /** Throws for one that nobody has resolved. */
  of(symbol: SymbolInfo): Found;
}

/** What a wrapper around a datafeed keeps for the symbols that it has resolved. */
export function symbolsInUse<Found>(): SymbolsInUse<Found> {
  // By the object that a chart passes back. A chart keeps what it started with when another one resolves the symbol
  // again: the feeds hold its live state and its sessions, and the same id can stand for another instrument then.
  const inUse = new WeakMap<SymbolInfo, Found>();
  // By our symbol id, for a copy of that object.
  const newest = new Map<string, Found>();
  return {
    add(info, found) {
      newest.set(info.id, found);
      inUse.set(info, found);
    },
    of(symbol) {
      const found = inUse.get(symbol) ?? newest.get(symbol.id);
      if (!found) {
        throw new Error(`Unknown symbol: "${symbol.id}"`);
      }
      inUse.set(symbol, found);
      return found;
    },
  };
}
