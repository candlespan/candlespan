# @candlespan/compare

## @candlespan/compare

```ts
export { ChartModule } from '@candlespan/core'
export interface CompareApi<in out Feed extends string = string> extends Surface {
  readonly active: readonly ComparedItem<Feed>[];
  add(symbol: Omit<ComparedSymbol<Feed>, 'key' | 'hidden'>): ComparedItem<Feed>;
  change(item: ComparedItem<Feed>, changes: Pick<ComparedSymbol, 'pane' | 'color' | 'hidden'>): void;
  remove(item: ComparedItem<Feed>): void;
  update(options: CompareLiveOptions<Feed>): void;
}
export interface CompareLiveOptions<Feed extends string = string> {
  search?: ((text: string, signal: AbortSignal) => Promise<readonly CompareMatch<NoInfer<Feed>>[]>) | undefined;
  datafeeds?: { readonly [Name in Feed]: Datafeed; } | undefined;
  max?: number | undefined;
  colors?: readonly string[] | undefined;
  onChange?: ((symbols: ComparedSymbol[]) => void) | undefined;
  controls?: boolean | undefined;
  legend?: boolean | undefined;
}
export interface CompareMatch<Feed extends string = string> extends SymbolMatch {
  datafeed?: Feed | undefined;
}
export interface CompareOptions<Feed extends string = string> extends CompareLiveOptions<Feed> {
  initial?: readonly ComparedSymbol[] | undefined;
}
export interface ComparedItem<Feed extends string = string> extends ComparedSymbol<Feed> {
  readonly key: string;
  readonly canLoad: boolean;
}
export interface ComparedSymbol<Feed extends string = string> {
  readonly symbol: string;
  readonly key?: string | undefined;
  readonly datafeed?: Feed | undefined;
  readonly pane?: 'main' | 'own' | undefined;
  readonly color?: string | undefined;
  readonly hidden?: boolean | undefined;
}
export function compare<const Feed extends string = never>(options?: CompareOptions<Feed>): ChartModule<'compare', CompareApi<Feed>, {
  symbols: readonly ComparedSymbol[];
}>;
// Not exported by @candlespan/compare, but part of the types above:
interface Surface {
  readonly isOpen: boolean;
  open(at?: HTMLElement): void;
  close(): void;
}
interface SymbolMatch {
  symbol: string;
  name?: string | undefined;
  description?: string | undefined;
  exchange?: string | undefined;
}
```
