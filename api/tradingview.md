# @candlespan/tradingview

## @candlespan/tradingview

```ts
export interface AdapterOptions {
  readonly builtIntervals?: boolean | undefined;
}
export { Datafeed } from '@candlespan/core'
export interface ForeignConfig {
  supported_resolutions?: readonly string[] | undefined;
}
export interface ForeignDatafeed {
  onReady(callback: (config: ForeignConfig) => void): void;
  resolveSymbol(name: string, onResolve: (symbol: ForeignSymbol) => void, onError: (reason: string) => void): void;
  getBars(symbol: ForeignSymbol, resolution: string, period: ForeignPeriod, onResult: (bars: Bar[], meta?: ForeignHistoryMeta) => void, onError: (reason: string) => void): void;
  subscribeBars(symbol: ForeignSymbol, resolution: string, onTick: (bar: Bar) => void, listenerId: string, onResetCacheNeeded: () => void): void;
  unsubscribeBars(listenerId: string): void;
  searchSymbols?(text: string, exchange: string, type: string, onResult: (items: ForeignSearchItem[]) => void): void;
}
export interface ForeignHistoryMeta {
  noData?: boolean | undefined;
  nextTime?: number | null | undefined;
}
export interface ForeignPeriod {
  from: number;
  to: number;
  countBack: number;
  firstDataRequest: boolean;
}
export interface ForeignSearchItem {
  symbol: string;
  ticker?: string | undefined;
  full_name?: string | undefined;
  description?: string | undefined;
  exchange?: string | undefined;
}
export interface ForeignSymbol {
  name: string;
  ticker?: string | undefined;
  full_name?: string | undefined;
  minmov: number;
  pricescale: number;
  timezone: string;
  session?: string | undefined;
  corrections?: string | undefined;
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
  data_status?: string | undefined;
  delay?: number | undefined;
}
export type SymbolSearch = (text: string, signal: AbortSignal) => Promise<readonly SymbolMatch[]>;
export function fromTradingViewDatafeed(feed: ForeignDatafeed, { builtIntervals }?: AdapterOptions): Datafeed;
export function searchFromTradingViewDatafeed(feed: ForeignDatafeed & Required<Pick<ForeignDatafeed, 'searchSymbols'>>): SymbolSearch;
// Not exported by @candlespan/tradingview, but part of the types above:
interface SymbolMatch {
  symbol: string;
  name?: string | undefined;
  description?: string | undefined;
  exchange?: string | undefined;
}
```
