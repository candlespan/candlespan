import type { SymbolMatch, SymbolSearch } from '../src/symbol-search.ts';
import { binanceRequest } from './binance-request.ts';

const LIMIT = 50;
const TIMEOUT = 60_000; // ms. The list has megabytes, and a request that hangs would hold up every later search

function toMatch(pair: Record<string, unknown> | null): SymbolMatch[] {
  const { symbol, status, baseAsset, quoteAsset } = pair ?? {};
  // A halted pair cannot be shown, see `resolveSymbol`.
  if (status !== 'TRADING' || typeof symbol !== 'string' || !symbol) {
    return [];
  }
  if (typeof baseAsset !== 'string' || typeof quoteAsset !== 'string') {
    return [];
  }
  return [{ symbol, description: `${baseAsset} / ${quoteAsset}`, exchange: 'Binance' }];
}

function readPairs(answer: unknown): SymbolMatch[] {
  const symbols = (answer as { symbols?: unknown } | null)?.symbols;
  if (!Array.isArray(symbols)) {
    throw new Error('Binance sent symbols that are no list');
  }
  const pairs = symbols.flatMap(toMatch);
  // Kept, it would say "No symbols found" from now on.
  if (!pairs.length) {
    throw new Error('Binance sent no pair that trades');
  }
  return pairs;
}

/** Searches the pairs of Binance. It has no request for that, so the whole list is loaded with the first search. */
export function createSymbolSearch({ fetch }: { fetch: typeof globalThis.fetch }): SymbolSearch {
  const request = binanceRequest(fetch);
  let pairs: Promise<SymbolMatch[]> | undefined;

  const load = async () => {
    try {
      // Without these two the answer has seven times the size.
      const filters = { symbolStatus: 'TRADING', showPermissionSets: 'false' };
      return readPairs(await request('exchangeInfo', filters, AbortSignal.timeout(TIMEOUT)));
    } catch (error) {
      pairs = undefined; // the next search tries again
      throw error;
    }
  };

  // Without the signal of the search: the list is for all of them.
  return async (text) => {
    const wanted = text.toUpperCase();
    const found = (await (pairs ??= load())).filter(({ symbol }) => symbol.includes(wanted));
    const isPrefix = ({ symbol }: SymbolMatch) => symbol.startsWith(wanted);
    return [...found.filter(isPrefix), ...found.filter((match) => !isPrefix(match))].slice(0, LIMIT);
  };
}
