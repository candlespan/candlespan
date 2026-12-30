import type { Bar, ChartError, Interval, SymbolInfo } from '../types.ts';

export type LoaderState =
  | { kind: 'loading' }
  | { kind: 'empty' }
  | { kind: 'failed'; message: string } // no bars to show, and the reason for a trader
  | { kind: 'ready'; live: boolean };

export interface LoaderEvents {
  /**
   * Bars or `complete` changed. `appended`: how many bars more, without older history. `from`: `bars` is the same list, and all bars before
   * this index are the same objects as at the last call. Missing: anything can have changed. `before`: the bars as they were, when new ones
   * came between them, so that counting from the last one leads to another time.
   */
  onBars(appended: number, from?: number, before?: readonly Bar[]): void;
  onState(state: LoaderState): void;
  onError(error: ChartError): void;
}

/** What a consumer of the loaded bars needs. */
export interface BarLoader {
  readonly bars: readonly Bar[]; // each one frozen: it is replaced and never changed
  readonly symbol: SymbolInfo | null;
  /** The object of the datafeed itself, which may know it by identity. Null once it says another symbol. */
  readonly resolved: SymbolInfo | null;
  readonly complete: boolean; // the oldest loaded bar is the first one that exists
  readonly olderFailed: boolean; // an older page could not be loaded, and is asked for again later
  readonly retries: boolean; // a load that failed goes on by itself
  /** Also used to switch. Asks for the symbol, unless `known` is what the datafeed has resolved it to. */
  load(symbol: string, interval: Interval, known?: SymbolInfo): void;
  needOlder(): void;
  /** Lets so many of the oldest bars go. `needOlder` brings them back. Nothing while history is asked, or if it has no older ones. */
  dropOldest(count: number): void;
  retry(): void; // starts over after a failure, does nothing otherwise
  destroy(): void;
}
