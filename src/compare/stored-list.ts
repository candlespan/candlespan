import { plain } from '../json.ts';
import { keyed, textIn, type Keyed } from '../keyed.ts';
import { because } from '../tell-page.ts';
import type { UndoStore } from '../undo.ts';
import type { Home } from '../module-types.ts';
import type { ComparedSymbol } from './options.ts';

/** An entry as it is stored. Everything in it that we do not know stays in it, also a pane of a newer version. */
export type KeyedSymbol = ComparedSymbol & Keyed;

/** Where the list is kept. */
export interface SymbolStore extends UndoStore<KeyedSymbol> {
  /** Undefined: the one of the page again. */
  set(symbols: readonly KeyedSymbol[] | undefined, home?: Home): void;
}

/** What the setting takes. Its own result goes through unchanged. */
export function readSymbols(value: unknown): readonly KeyedSymbol[] {
  if (!Array.isArray(value)) {
    throw new TypeError('The compared symbols have to be a list');
  }
  return keyed<ComparedSymbol>(value, 'symbol');
}

/** `initial` of the page, and what is left out of it. Whatever the page does with its list later, this stays. Never throws. */
export function startingSymbols(initial: unknown = []): {
  readonly symbols: readonly KeyedSymbol[];
  readonly flaws: readonly Error[];
} {
  if (!Array.isArray(initial)) {
    return { symbols: [], flaws: [new TypeError('"initial" has to be a list')] };
  }
  const flaws: Error[] = [];
  // One by one: what JSON cannot write costs only its own entry.
  const entries = Array.from(initial, (entry: unknown, at) => {
    try {
      const own = plain(entry);
      if (textIn(own, 'symbol')) {
        return own;
      }
      throw new TypeError('It has no "symbol"');
    } catch (why) {
      flaws.push(because(`Entry ${at} of "initial" is left out`, why));
      return undefined;
    }
  });
  return { symbols: readSymbols(entries), flaws };
}
