# @candlespan/toolbar

## @candlespan/toolbar/interval-menu

```ts
export { ChartModule } from '@candlespan/core'
export interface IntervalMenuApi extends Omit<SettingsApi<IntervalSettings>, 'update'>, Surface {
  update(changes: Omit<IntervalMenuOptions, 'favorites'> & {
    readonly favorites?: IntervalMenuOptions['favorites'] | IntervalSettings['favorites'];
  }): void;
}
export interface IntervalMenuOptions {
  readonly available?: readonly Interval[] | undefined;
  readonly denied?: { readonly [Each in Interval]?: string | undefined; } | undefined;
  readonly onDenied?: ((interval: Interval) => void) | undefined;
  readonly favorites?: readonly Interval[] | undefined;
  readonly place?: ControlPlace | undefined;
  readonly controls?: boolean | undefined;
}
export interface IntervalSettings {
  favorites: readonly {
    readonly key: Interval;
  }[];
}
export { SettingsApi } from '@candlespan/core'
export function intervalMenu(options?: IntervalMenuOptions): ChartModule<'intervalMenu', IntervalMenuApi, IntervalSettings>;
// Not exported by @candlespan/toolbar/interval-menu, but part of the types above:
interface Surface {
  readonly isOpen: boolean;
  open(at?: HTMLElement): void;
  close(): void;
}
type ControlPlace = 'top' | 'end' | HTMLElement;
```

## @candlespan/toolbar/chart-settings

```ts
export interface ChartLook {
  upOnDark: string;
  downOnDark: string;
  upOnLight: string;
  downOnLight: string;
  grid: boolean;
  legend: boolean;
  timezone: string;
}
export { ChartModule } from '@candlespan/core'
export interface ChartSettingsApi extends Omit<SettingsApi<ChartLook>, 'update'>, Panel {
  readonly isOpen: boolean;
}
export interface ChartSettingsOptions {
  readonly place?: 'side' | HTMLElement | undefined;
  readonly controls?: boolean | undefined;
}
export { SettingsApi } from '@candlespan/core'
export function chartSettings(options?: ChartSettingsOptions): ChartModule<typeof NAME, ChartSettingsApi, ChartLook>;
// Not exported by @candlespan/toolbar/chart-settings, but part of the types above:
const NAME = "chartSettings";
interface Panel {
  readonly isOpen: boolean;
  open(at?: HTMLElement): void;
  close(): void;
}
```

## @candlespan/toolbar/symbol-search

```ts
export { ChartModule } from '@candlespan/core'
export interface SymbolMatch {
  symbol: string;
  name?: string | undefined;
  description?: string | undefined;
  exchange?: string | undefined;
}
export type SymbolSearch = (text: string, signal: AbortSignal) => Promise<readonly SymbolMatch[]>;
export interface SymbolSearchApi extends Surface {
  update(options: Partial<SymbolSearchOptions>): void;
}
export interface SymbolSearchOptions {
  search: SymbolSearch;
  delay?: number | undefined;
  limit?: number | undefined;
  placeholder?: string | undefined;
  place?: ControlPlace | undefined;
  controls?: boolean | undefined;
}
export function symbolSearch(options: SymbolSearchOptions): ChartModule<'symbolSearch', SymbolSearchApi>;
```

## @candlespan/toolbar/navigation

```ts
export { ChartModule } from '@candlespan/core'
export interface NavigationApi extends Surface {
  goTo(day: string | number): Promise<boolean>;
  latest(): Promise<boolean>;
  update(changes: Partial<NavigationOptions>): void;
}
export interface NavigationOptions {
  readonly controls?: boolean | undefined;
  readonly place?: ControlPlace | undefined;
  readonly latest?: boolean | undefined;
}
export function navigation(options?: NavigationOptions): ChartModule<'navigation', NavigationApi>;
```

## @candlespan/toolbar/quote

```ts
export { ChartModule } from '@candlespan/core'
export interface QuoteApi {
  update(changes: Partial<QuoteOptions>): void;
}
export interface QuoteBase {
  price: number;
  day: string;
  until?: number | undefined;
}
export interface QuoteOptions {
  since?: ((symbol: Readonly<SymbolInfo>, signal: AbortSignal) => Promise<QuoteBase | null>) | undefined;
  place?: ControlPlace | undefined;
}
export function quote(options?: QuoteOptions): ChartModule<'quote', QuoteApi>;
```

## @candlespan/toolbar/picture

```ts
export { ChartModule } from '@candlespan/core'
export interface PictureApi {
  take(): Promise<Blob>;
  copy(): Promise<void>;
  save(): Promise<void>;
  update(changes: Partial<PictureOptions>): void;
}
export interface PictureCaption {
  readonly text?: string | undefined;
  readonly logo?: string | undefined;
}
export interface PictureOptions {
  readonly controls?: boolean | undefined;
  readonly place?: ControlPlace | undefined;
  readonly caption?: boolean | PictureCaption | undefined;
}
export function picture(options?: PictureOptions): ChartModule<'picture', PictureApi>;
```

## @candlespan/toolbar/more

```ts
export { ChartModule } from '@candlespan/core'
export function more(): ChartModule<'more'>;
```
