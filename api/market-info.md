# @candlespan/market-info

## @candlespan/market-info

```ts
export { ChartModule } from '@candlespan/core'
export interface DayPhases {
  readonly main: readonly string[];
  readonly before?: readonly string[] | undefined;
  readonly after?: readonly string[] | undefined;
  readonly night?: readonly string[] | undefined;
}
export interface Fact {
  readonly label: Known<'Base currency' | 'Price currency' | 'Price step' | 'Contract size' | 'Smallest order' | 'Largest order' | 'Order step' | 'Smallest stop distance' | 'Margin' | 'Commission' | 'Overnight, long' | 'Overnight, short' | 'Expires' | 'Country' | 'Sector' | 'ISIN'>;
  readonly replaces?: OurRow | undefined;
  readonly value: string | number | Date | {
    readonly day: string;
  } | null;
  readonly unit?: string | undefined;
  readonly detail?: string | undefined;
  readonly link?: string | undefined;
}
export interface FactGroup {
  readonly title?: string | undefined;
  readonly text?: string | undefined;
  readonly rows?: readonly Fact[] | undefined;
}
export type Known<Text extends string> = Text | (string & {});
export interface MarketDay {
  readonly day: number;
  readonly name: string | null;
  readonly certain: boolean;
  readonly sessions: readonly MarketSession[];
}
export type MarketHours = TradingHours | {
  readonly week: { readonly [Day in Weekday]?: readonly string[] | DayPhases | undefined; };
  readonly exceptions?: Readonly<Record<string, readonly string[] | NamedDay>> | undefined;
  readonly timezone?: string | undefined;
};
export interface MarketInfo {
  readonly description?: string | undefined;
  readonly exchange?: string | undefined;
  readonly kind?: Known<'Share' | 'Fund' | 'Index' | 'Currency pair' | 'Crypto' | 'Commodity' | 'Future' | 'Option' | 'CFD'> | undefined;
  readonly base?: string | undefined;
  readonly hours?: MarketHours | undefined;
  readonly status?: MarketStatus | null | undefined;
  readonly groups?: readonly FactGroup[] | undefined;
}
export interface MarketInfoApi extends Panel {
  readonly now: MarketNow;
  watch(listener: () => void): () => void;
  reload(): void;
  update(options: Partial<Omit<MarketInfoOptions, 'clock'>>): void;
}
export interface MarketInfoOptions {
  readonly source: MarketSource;
  readonly place?: 'side' | HTMLElement | undefined;
  readonly controls?: boolean | undefined;
  readonly notice?: boolean | undefined;
  readonly without?: readonly ('state' | 'hours' | OurRow)[] | undefined;
  readonly pinned?: string | HTMLElement | undefined;
  readonly again?: number | undefined;
  readonly onLink?: ((link: string, symbolId: string) => void) | undefined;
  readonly clock?: {
    now(): number;
    after(milliseconds: number, run: () => void): () => void;
  } | undefined;
}
export interface MarketMoment {
  readonly time: number;
  readonly certain: boolean;
}
export interface MarketNow {
  readonly symbolId: string | null;
  readonly answer: 'waiting' | 'here' | 'failed' | 'old';
  readonly answered: number | null;
  readonly info: MarketInfo | null;
  readonly state: MarketState | null;
  readonly days: readonly MarketDay[];
  readonly timezone: string | null;
}
export type MarketPhase = keyof DayPhases;
export interface MarketSession {
  readonly phase: MarketPhase;
  readonly start: number;
  readonly end: number;
}
export interface MarketSource {
  info(symbolId: string, signal: AbortSignal): MarketInfo | Promise<MarketInfo>;
  watch?(symbolId: string, tell: (changed: MarketInfo) => void, lost: () => void): () => void;
  time?(): number;
}
export interface MarketState {
  readonly is: 'open' | 'before' | 'after' | 'night' | 'break' | 'closed' | 'halted' | 'unknown';
  readonly certain: boolean;
  readonly reason: string | null;
  readonly next: (MarketMoment & {
    readonly what: 'begins' | 'ends' | 'back';
    readonly phase: MarketPhase | null;
  }) | null;
  readonly opens: MarketMoment | null;
}
export type MarketStatus =
{
  readonly state: 'open';
  readonly until: number;
  readonly closes?: number | undefined;
  readonly reason?: string | undefined;
} |
{
  readonly state: 'halted' | 'closed';
  readonly reason?: string | undefined;
  readonly back?: number | undefined;
};
export interface NamedDay extends DayPhases {
  readonly name?: string | undefined;
}
export type OurRow = 'base' | 'currency' | 'step';
export function marketInfo(options: MarketInfoOptions): ChartModule<'marketInfo', MarketInfoApi>;
// Not exported by @candlespan/market-info, but part of the types above:
interface Panel {
  readonly isOpen: boolean;
  open(at?: HTMLElement): void;
  close(): void;
}
```
