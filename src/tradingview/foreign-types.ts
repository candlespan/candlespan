import type { Bar } from '../types.ts';

// The parts of a TradingView-style datafeed that the adapter touches, typed from the public documentation.
// Method syntax on purpose: a datafeed declared with narrower parameter types stays assignable.

/** What onReady answers with. */
export interface ForeignConfig {
  supported_resolutions?: readonly string[] | undefined;
}

export interface ForeignSymbol {
  name: string;
  /** Preferred over the names as the identifier. */
  ticker?: string | undefined;
  /** With the exchange, preferred over `name`. */
  full_name?: string | undefined;
  minmov: number;
  /** `minmov / pricescale` is the smallest price step. */
  pricescale: number;
  timezone: string;
  session?: string | undefined;
  corrections?: string | undefined;
  /** Dates on which the market is closed: `20261225,20270101`. */
  session_holidays?: string | undefined;
  supported_resolutions?: readonly string[] | undefined;
  has_intraday?: boolean | undefined;
  has_seconds?: boolean | undefined;
  has_daily?: boolean | undefined;
  has_weekly_and_monthly?: boolean | undefined;
  intraday_multipliers?: readonly string[] | undefined;
  seconds_multipliers?: readonly string[] | undefined;
  daily_multipliers?: readonly string[] | undefined;
  weekly_multipliers?: readonly string[] | undefined;
  monthly_multipliers?: readonly string[] | undefined;
  /** `delayed_streaming` and `endofday` are not live. */
  data_status?: string | undefined;
  /** Of the prices, in seconds. -1 for the end of the day. */
  delay?: number | undefined;
}

export interface ForeignPeriod {
  /** Unix seconds, inclusive. */
  from: number;
  /** Unix seconds, exclusive. */
  to: number;
  /** Bars wanted, counted back from `to`. */
  countBack: number;
  firstDataRequest: boolean;
}

export interface ForeignHistoryMeta {
  noData?: boolean | undefined;
  /** Time of the closest older bar, in seconds or milliseconds. */
  nextTime?: number | null | undefined;
}

/** What a search finds. */
export interface ForeignSearchItem {
  /** The short name, not unique. */
  symbol: string;
  /** Identifies the instrument. */
  ticker?: string | undefined;
  /** With the exchange. */
  full_name?: string | undefined;
  description?: string | undefined;
  exchange?: string | undefined;
}

export interface ForeignDatafeed {
  onReady(callback: (config: ForeignConfig) => void): void;
  resolveSymbol(name: string, onResolve: (symbol: ForeignSymbol) => void, onError: (reason: string) => void): void;
  getBars(
    symbol: ForeignSymbol,
    resolution: string,
    period: ForeignPeriod,
    onResult: (bars: Bar[], meta?: ForeignHistoryMeta) => void,
    onError: (reason: string) => void,
  ): void;
  subscribeBars(
    symbol: ForeignSymbol,
    resolution: string,
    onTick: (bar: Bar) => void,
    listenerId: string,
    onResetCacheNeeded: () => void,
  ): void;
  unsubscribeBars(listenerId: string): void;
  searchSymbols?(text: string, exchange: string, type: string, onResult: (items: ForeignSearchItem[]) => void): void;
}
