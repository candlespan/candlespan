# @candlespan/layouts

## @candlespan/layouts

```ts
export { ChartError } from '@candlespan/core'
export { ChartModule } from '@candlespan/core'
export interface ChartWithLayouts {
  state(): ChartState;
  settings(): SavedChart;
  sharesSymbol(): boolean;
  show(saved: SavedChart): void;
  go(place: {
    readonly symbol?: string | undefined;
    readonly interval?: Interval | undefined;
  }): void;
  hold(run: () => void): void;
}
export interface EarlierLayout {
  readonly at: number;
  readonly value: StoredLayout;
}
export interface JoinedChart {
  readonly saved: SavedChart;
  changed(saved: SavedChart, before: SavedChart): void;
  isNew(later: () => void): boolean | undefined;
  moved(state: ChartState): void;
  leave(): void;
}
export type Json = null | boolean | number | string | readonly Json[] | {
  readonly [name: string]: Json;
};
export type LayoutAnswer = LayoutRow | ({
  readonly id: string;
} & LayoutsRefused);
export interface LayoutCall {
  readonly signal: AbortSignal;
  readonly leaving: boolean;
}
export interface LayoutChange {
  readonly id: string;
  readonly basedOn: number;
  readonly value: StoredLayout | StoredPerson | null;
  readonly keep?: true | undefined;
}
export interface LayoutInList {
  readonly id: string;
  readonly name: string | null;
  readonly always: string | null;
  readonly isNewer: boolean;
}
export interface LayoutRow {
  readonly id: string;
  readonly rev: number;
  readonly value: unknown;
  readonly at: number;
}
export interface LayoutStorage {
  load(call: LayoutCall): Promise<readonly LayoutRow[] | LayoutsRefused>;
  save(changes: readonly LayoutChange[], call: LayoutCall): Promise<readonly LayoutAnswer[] | LayoutsRefused>;
  earlier?: ((id: string, call: LayoutCall) => Promise<readonly EarlierLayout[]>) | undefined;
  watch?: ((changed: () => void) => () => void) | undefined;
}
export interface LayoutStore {
  last(chart: string): LastView | null;
  ready(): Promise<void>;
  readonly state: LayoutsState;
  watch(listener: () => void): () => void;
  open(id: string): void;
  create(name: string, from?: 'open' | 'page'): string;
  rename(id: string, name: string): void;
  setAlways(id: string, symbol: string | null): void;
  remove(id: string): void;
  undo(): void;
  earlier(id: string): Promise<readonly EarlierLayout[]>;
  goBack(id: string, at: number): void;
  readonly page: Json | null;
  setPage(page: Json): void;
  join(chart: string, to: ChartWithLayouts): JoinedChart;
  flush(): Promise<number>;
  destroy(): void;
}
export interface LayoutStoreOptions {
  readonly here: LayoutsHere;
  readonly storage?: LayoutStorage | undefined;
  readonly onError?: ((error: ChartError) => void) | undefined;
}
export interface LayoutsApi extends Surface {
  update(changes: Pick<LayoutsOptions, 'controls' | 'place'>): void;
}
export { LayoutsHere } from '@candlespan/core/storage'
export interface LayoutsOptions {
  readonly store: LayoutStore;
  readonly chart: string;
  readonly controls?: boolean | undefined;
  readonly place?: ControlPlace | undefined;
}
export interface LayoutsRefused {
  readonly refused: ShownText;
}
export interface LayoutsState {
  readonly layouts: readonly LayoutInList[];
  readonly open: string | null;
  readonly savedAt: number | null;
  readonly saving: 'saved' | 'saving' | 'waiting';
  readonly loading: 'loaded' | 'loading' | 'not-loaded';
  readonly problem: ShownText | null;
  readonly onlyHere: boolean;
  readonly onlyOnThisPage: boolean;
  readonly canUndo: {
    readonly is: 'removed' | 'went-back';
    readonly name: string | null;
  } | null;
}
export interface PageHere {
  watch(seen: (isSeen: boolean) => void): () => void;
  whenFree(run: () => void): void;
}
export interface ShownText {
  readonly text: string;
  readonly values?: Readonly<Record<string, string | number>> | undefined;
}
export interface StoredChart {
  readonly opens: {
    readonly symbol: string;
    readonly interval: Interval;
  };
  readonly settings: SavedModules;
}
export interface StoredLayout {
  readonly version: 1;
  readonly name: string | null;
  readonly charts: {
    readonly [chart: string]: StoredChart;
  };
  readonly always?: string | undefined;
  readonly page?: Json | undefined;
}
export interface StoredPerson {
  readonly version: 1;
  readonly settings: SavedModules;
}
export interface TextsHere {
  read(name: string): string | null;
  write(name: string, text: string | null): void;
}
export function applyLayouts({ rows, earlier }: {
  readonly rows: Map<string, LayoutRow>;
  readonly earlier?: Map<string, readonly EarlierLayout[]> | undefined;
}, changes: readonly LayoutChange[], now?: number): LayoutAnswer[];
export function layoutStore({ here, onError, storage }: LayoutStoreOptions): LayoutStore;
export function layouts(options: LayoutsOptions): ChartModule<'layouts', LayoutsApi>;
// Not exported by @candlespan/layouts, but part of the types above:
interface Surface {
  readonly isOpen: boolean;
  open(at?: HTMLElement): void;
  close(): void;
}
type ControlPlace = 'top' | 'end' | HTMLElement;
```

## @candlespan/layouts/linked

```ts
export { ChartModule } from '@candlespan/core'
export interface Linked extends ChartModule<'linked', LinkedApi, LinkedSettings> {
  readonly activeChart: ChartState | null;
  watch(listener: () => void): () => void;
  set(changes: {
    readonly symbol?: string | undefined;
    readonly interval?: Interval | undefined;
  }): void;
  readonly placeRow: (element: HTMLElement | null) => void;
}
export interface LinkedApi extends SettingsApi<LinkedSettings> {
  readonly isActive: boolean;
  activate(): void;
}
export interface LinkedOptions {
  readonly symbol?: boolean | undefined;
  readonly interval?: boolean | undefined;
  readonly crosshair?: boolean | undefined;
}
export interface LinkedSettings {
  symbol: boolean;
  interval: boolean;
  crosshair: boolean;
}
export { SettingsApi } from '@candlespan/core'
export function linked(options?: LinkedOptions): Linked;
```
