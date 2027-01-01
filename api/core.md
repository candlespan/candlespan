# @candlespan/core

## @candlespan/core

```ts
export type AnyModule = ChartModule<string, unknown, any>;
export interface Bar {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number | undefined;
  closed?: boolean | undefined;
}
export interface BarsRequest extends LiveRequest {
  before?: number | undefined;
  limit: number;
}
export type Changes<Set extends object> = { readonly [Key in keyof Set]?: Set[Key] | undefined; };
export interface Chart<E extends ModuleEntry = never> {
  readonly state: ChartState;
  readonly modules: ModuleApis<E>;
  readonly saved: SavedChart<E>;
  open: (saved: SavedChart<E>) => void;
  ready(): Promise<ReadyApis<E>>;
  update: (changes: Partial<Omit<ChartOptions<E>, 'saved' | 'barWidth'>>) => void;
  closeTop(): boolean;
  reload(): void;
  applyTheme(element: HTMLElement): () => void;
  destroy(): void;
}
export class ChartError extends Error {
  readonly name = "ChartError";
  readonly code: ChartErrorCode;
  readonly module: string | undefined;
  readonly cause?: unknown;
  constructor(code: ChartErrorCode, message: string, options?: {
    cause?: unknown;
    module?: string | undefined;
  });
}
export type ChartErrorCode = 'datafeed' | 'invalid-data' | 'interval-unavailable' |
'webgl-unavailable' | 'render-failed' |
'module-failed' |
'module-error' |
'save-failed';
export interface ChartLink {
  readonly crosshair: LinkedCrosshair;
  watchUse(listener: () => () => void): void;
  mark(isOn: boolean): void;
  placeRow(element: HTMLElement | null, isShown?: boolean): void;
}
export interface ChartModule<Name extends string = string, Api = never, Set extends object = {}> {
  readonly name: Name;
  readonly title?: string | undefined;
  readonly settings?: { readonly [Key in keyof Set]-?: Setting<Set[Key]>; } | undefined;
  attach(chart: ModuleChart<Set>): Attached<Api>;
}
export interface ChartOptions<E extends ModuleEntry = ModuleEntry> {
  symbol: string;
  interval: Interval;
  datafeed: Datafeed;
  timezone?: string | undefined;
  modules?: readonly E[] | undefined;
  fixed?: readonly NoInfer<SettingName<E>>[] | undefined;
  saved?: NoInfer<SavedChart<E>> | undefined;
  barWidth?: number | undefined;
  onError?: ((error: ChartError) => void) | undefined;
  onChange?: ((state: ChartState) => void) | undefined;
  onSave?: ((saved: NoInfer<SavedChart<E>>, before: NoInfer<SavedChart<E>>) => void) | undefined;
  onReadout?: ((readout: Readout | null) => void) | undefined;
  candles?: {
    width?: number | undefined;
    wicks?: boolean | undefined;
    hollow?: boolean | undefined;
  } | undefined;
  grid?: false | {
    vertical?: boolean | undefined;
    horizontal?: boolean | undefined;
  } | undefined;
  crosshair?: false | {
    vertical?: boolean | undefined;
    horizontal?: boolean | undefined;
    labels?: boolean | undefined;
  } | undefined;
  lastPrice?: false | {
    line?: false | 'short' | 'full' | undefined;
    color?: 'text' | 'direction' | undefined;
    label?: boolean | undefined;
  } | undefined;
  legend?: false | {
    symbol?: boolean | undefined;
    time?: boolean | undefined;
    prices?: boolean | undefined;
    modules?: boolean | undefined;
    background?: number | undefined;
  } | undefined;
  priceAxis?: false | {
    margin?: number | undefined;
    minWidth?: number | undefined;
    format?: ((price: number) => string) | undefined;
  } | undefined;
  timeAxis?: false | {
    format?: ((time: number, kind: 'tick' | 'crosshair') => string) | undefined;
  } | undefined;
  view?: {
    barWidth?: number | undefined;
    minBarWidth?: number | undefined;
    maxBarWidth?: number | undefined;
    maxBars?: number | false | undefined;
    rightBars?: number | undefined;
  } | undefined;
  input?: false | {
    drag?: boolean | undefined;
    wheel?: boolean | undefined;
    pinch?: boolean | undefined;
    keyboard?: boolean | undefined;
    priceAxis?: boolean | undefined;
  } | undefined;
  panes?: {
    height?: number | undefined;
    maxHeight?: number | undefined;
  } | undefined;
}
export interface ChartState {
  readonly symbol: string;
  readonly info: Readonly<SymbolInfo> | null;
  readonly interval: Interval;
  readonly status: 'loading' | 'ready' | 'empty' | 'failed';
  readonly timezone: string | null;
  readonly message: string | null;
  readonly live: boolean;
  readonly theme: Theme;
  readonly language: Language;
  readonly chartType: string;
  readonly scale: ScaleName;
  readonly priceLabels: PriceLabels;
  readonly barWidth: number;
}
export interface ChartType {
  readonly id: string;
  readonly name: string;
  readonly derived?: boolean | undefined;
  readonly layer: Layer;
}
export interface ChoiceField<Option extends string> {
  readonly type: 'choice';
  readonly label: string;
  readonly options: readonly Option[];
  readonly default: Option;
  readonly labels?: { readonly [Each in Option]?: string | undefined; } | undefined;
}
export interface ContextItem {
  readonly key: string;
  readonly label: string;
  readonly icon?: string | undefined;
  readonly box?: 16 | 24 | undefined;
  readonly choice?: {
    readonly is: 'toggle' | 'one';
    readonly on: boolean;
  } | undefined;
  readonly off?: string | undefined;
  readonly note?: string | undefined;
  run(): void;
}
export interface ContextMenu {
  readonly place: MenuPlace;
  readonly title?: string | undefined;
  readonly groups: readonly MenuGroup[];
  readonly clientX: number;
  readonly clientY: number;
}
export interface CrosshairAt {
  readonly index: number;
  readonly price: number | null;
}
export interface Datafeed {
  resolveSymbol(symbol: string, signal: AbortSignal): Promise<SymbolInfo>;
  getBars(request: BarsRequest, signal: AbortSignal): Promise<readonly Bar[]>;
  subscribeBars(request: LiveRequest, handlers: LiveHandlers): () => void;
}
export type Direction = 'up' | 'down' | 'flat';
export type Field = {
  readonly type: 'integer' | 'number';
  readonly label: string;
  readonly default: number;
  readonly min?: number | undefined;
  readonly max?: number | undefined;
} | {
  readonly type: 'percent';
  readonly label: string;
  readonly default: number;
  readonly min?: number | undefined;
  readonly max?: number | undefined;
} | {
  readonly type: 'color';
  readonly label: string;
  readonly default: string;
} | {
  readonly type: 'switch';
  readonly label: string;
  readonly default: boolean;
} | ChoiceField<string> | {
  readonly type: 'text';
  readonly label: string;
  readonly default: string;
  readonly max?: number | undefined;
} | {
  readonly type: 'source';
  readonly label: string;
  readonly default: PriceName;
};
export interface Frame {
  readonly bars: readonly Bar[];
  readonly from: number;
  readonly to: number;
  readonly width: number;
  readonly height: number;
  readonly legendHeight: number;
  readonly barWidth: number;
  readonly bodyWidth: number;
  readonly wickWidth: number;
  readonly theme: Theme;
  x(index: number): number;
  y(value: number): number;
  value(y: number): number;
  index(x: number): number;
}
export interface Hit {
  readonly distance: number;
  readonly cursor?: string | undefined;
  readonly title?: string | undefined;
  readonly icon?: string | undefined;
  readonly selected?: boolean | undefined;
  readonly covers?: boolean | undefined;
  readonly inside?: boolean | undefined;
  readonly guarded?: HitList | undefined;
  press?(at: PointerAt): void;
  drag?(at: PointerAt): Hold;
  menu?(at: PointerAt): boolean;
  readonly items?: 'row' | ((at: PointerAt) => readonly ContextItem[]) | undefined;
}
export interface HitList {
  open(question: HitQuestion): OpenHitList | null;
}
export interface HitQuestion {
  readonly hits: readonly Pick<Hit, 'title' | 'icon'>[];
  readonly at: PointerAt;
  text(english: string): string;
  pick(hit: number): void;
  closed(focus: boolean): void;
}
export interface Hold {
  move(at: PointerAt): void;
  release(at: PointerAt & {
    readonly edge: boolean;
  }): void;
  cancel(reason: string): void;
}
export type Home = 'layout' | 'person';
export interface InputChart {
  readonly root: HTMLElement;
  beside(): readonly HTMLElement[];
  frame(): Frame | null;
  at(point: InputPoint, touch: boolean): (PointerAt & {
    readonly edge: boolean;
  }) | null;
  hold(on: boolean): void;
  repaint(): void;
  escape(): void;
  run(call: () => void): void;
  guard(drag: () => Hold): Hold;
}
export interface InputGesture {
  grabs(): boolean;
  takes(): boolean;
  cursorAt(point: InputPoint): string | undefined;
  over(point: InputPoint | null): void;
  press(point: InputPoint, touch: boolean): void;
  drag(): boolean;
  move(point: InputPoint): void;
  release(point: InputPoint): boolean;
  cancel(reason: string): boolean;
  end(reason: string, told: boolean): void;
  leaves(event: KeyboardEvent): boolean;
  cross(at: {
    readonly index: number;
    readonly value: number;
  } | null): void;
  crossOn(frame: Frame): {
    readonly x: number;
    readonly y: number;
  } | null | undefined;
}
export interface InputPoint {
  readonly x: number;
  readonly y: number;
  readonly keys?: Pick<PointerAt, 'shift' | 'ctrl' | 'alt'>;
}
export type InputRules = (chart: InputChart) => InputGesture;
export type Interval = `${number}${IntervalUnit}`;
export type IntervalUnit = 's' | 'm' | 'h' | 'D' | 'W' | 'M';
export type IsNewChart = (later: () => void) => boolean | undefined;
export interface Kept<T> {
  readonly default: T;
  read(value: unknown): T;
}
export interface Language {
  locale?: string | undefined;
  texts?: Readonly<Record<string, string>> | undefined;
}
export interface LastView {
  readonly symbol: string;
  readonly interval: Interval;
  readonly barWidth?: number | undefined;
}
export interface Layer {
  readonly order?: 'below' | 'above' | 'front' | undefined;
  readonly history?: number | undefined;
  needsBefore?(time: number): boolean;
  readonly future?: ((index: number) => number) | undefined;
  update?(data: {
    bars: readonly Bar[];
    symbol: SymbolInfo;
    complete: boolean;
    interval: Interval;
    waited: number;
    changedFrom?: number | undefined;
  }): void;
  range?(from: number, to: number): {
    min: number;
    max: number;
  } | null;
  draw(painter: Painter, frame: Frame): void;
  legend?: LegendRows | undefined;
  hit?(at: PointerAt, frame: Frame): Hit | readonly Hit[] | null;
  readonly other?: OtherPrices | undefined;
}
export interface LegendRow {
  key?: string | undefined;
  always?: boolean | undefined;
  label: string;
  values: {
    text: string;
    color: string;
    late?: boolean | undefined;
    extra?: boolean | undefined;
  }[];
  note?: {
    readonly text: string;
    readonly kind: 'quiet' | 'error';
  } | undefined;
  actions?: {
    icon: 'settings' | 'edit' | 'hide' | 'show' | 'remove' | 'again' | 'undo';
    label: string;
    run(button: HTMLElement): void;
  }[] | undefined;
  onHeld?: ((isHeld: boolean) => void) | undefined;
}
export interface LegendRows {
  (index: number): LegendRow | null;
  readonly view: {
    readonly [OURS]: 'legend-rows';
  };
}
export interface LinkRules {
  readonly [OURS]: 'links';
}
export interface LinkedCrosshair {
  watch(listener: (at: CrosshairAt | null) => void): void;
  show(at: CrosshairAt | null): void;
}
export interface LiveHandlers {
  onBar(bar: Bar): void;
  onDisconnect(): void;
  onReconnect(): void;
}
export interface LiveRequest {
  symbol: SymbolInfo;
  interval: Interval;
}
export interface Logarithm {
  to(price: number): number;
  from(place: number): number;
  ticks(range: {
    readonly min: number;
    readonly max: number;
  }, height: number, step: number, spacing: number, offset: number): number[];
}
export interface MenuGroup {
  readonly title?: string | undefined;
  readonly about?: 'orders' | 'price' | 'view' | 'settings' | undefined;
  readonly items: readonly ContextItem[];
}
export interface MenuPart {
  items?(place: MenuPlace): MenuGroup | null;
  selected?(): MenuGroup | null;
  change?(menu: ContextMenu): readonly MenuGroup[];
}
export interface MenuPlace {
  readonly area: 'plot' | 'pane' | 'price-axis' | 'pane-axis' | 'time-axis';
  readonly price: number | null;
  readonly time: number | null;
}
export interface MenuRules {
  readonly [OURS]: 'menus';
}
export type ModuleApis<E extends ModuleEntry> = { readonly [M in Named<E> as M['name']]: M['api'] | undefined; };
export interface ModuleChart<Set extends object = {}> {
  readonly main: Pane;
  readonly settings: ModuleSettings<Set>;
  addPane(options?: {
    range?: {
      min: number;
      max?: number | undefined;
    } | undefined;
    format?: ((value: number) => string) | undefined;
  }): Pane;
  addElement(place: 'top' | 'end' | 'left' | 'side' | 'over' | HTMLElement, element: HTMLElement): () => void;
  focus(): void;
  watch(listener: (state: ChartState) => void): void;
  watchReadout(listener: (readout: Readout | null) => void): void;
  update(changes: {
    symbol?: string;
    interval?: Interval;
  }): void;
  loadSymbol(rules: OtherSymbolRules, symbol: string, datafeed?: Datafeed): OtherSymbol;
  datafeed(): Datafeed;
  scope(): Owner;
  redraw(): void;
  show(rules: PlaceRules, place: 'latest' | {
    readonly from?: number | undefined;
    readonly to?: number | undefined;
    readonly low?: number | undefined;
    readonly high?: number | undefined;
    readonly pages?: number | undefined;
    readonly fills?: boolean | undefined;
    readonly rightBars?: number | undefined;
  }): Promise<boolean>;
  takeSelection(lost: () => void): () => void;
  addKeys(listener: (event: KeyboardEvent) => boolean): () => void;
  takeInput(rules: InputRules): TakenInput;
  addMenu(part: MenuPart | MenuRules): () => void;
  setTheme(theme: Theme): void;
  checkTheme(theme: Theme): void;
  setLanguage(language: Language): void;
  setType(type: ChartType | null): void;
  setScale(setting: ScaleSetting | null): void;
  setOptions(over: OptionsOver | null): void;
  watchOptions(listener: (page: OptionsOver & {
    readonly theme: Theme;
  }) => void): void;
  text(english: string, values?: Record<string, string | number>): string;
  notice(text: string | null): void;
  reportError(error: unknown): void;
  link(rules: LinkRules): ChartLink;
  readonly whole: WholeChart;
}
export type ModuleEntry<M extends AnyModule = AnyModule> = M | (() => Promise<M>) | TitledEntry<M>;
export interface ModuleSettings<Set extends object> {
  readonly now: Readonly<Set>;
  readonly from: { readonly [Key in keyof Set]: 'page' | Home; };
  readonly fixed: readonly string[];
  readonly opened: number;
  watch(listener: () => void): void;
  set(changes: Changes<Set>, home?: Home): void;
  setDefaults(changes: Changes<Set>): void;
}
export interface ModuleTable {
  readonly name: string;
  readonly title: string;
  readonly fields: Readonly<Record<string, Field>>;
  readonly settings: ModuleSettings<Record<string, unknown>>;
}
export interface OpenHitList {
  readonly element: HTMLElement;
  place(frame: Frame): {
    x: number;
    y: number;
  } | null;
  refresh(): void;
  close(): void;
}
export interface OptionsOver extends Pick<ChartOptions, 'timezone'> {
  readonly grid?: boolean | undefined;
  readonly prices?: boolean | undefined;
  readonly modules?: boolean | undefined;
  readonly up?: string | undefined;
  readonly down?: string | undefined;
}
export interface OtherPrices {
  readonly symbol: OtherSymbol;
  price(index: number): number | null;
  readonly color?: string | undefined;
}
export interface OtherSymbol {
  readonly info: Readonly<SymbolInfo> | null;
  readonly bars: readonly Bar[];
  readonly status: ChartState['status'];
  readonly message: string | null;
  readonly live: boolean;
  readonly missing: 'loading' | 'failed' | null;
  format(price: number): string;
  reload(datafeed?: Datafeed): void;
  remove(): void;
}
export interface OtherSymbolRules {
  readonly [OURS]: 'other-symbols';
}
export interface Owner {
  readonly signal: AbortSignal;
}
export interface Painter {
  rect(x: number, y: number, width: number, height: number, color: string, opacity?: number): void;
  line(points: ArrayLike<number>, width: number, color: string, opacity?: number): void;
  fill(one: ArrayLike<number>, other: ArrayLike<number>, color: string, opacity?: number, fade?: {
    readonly full: number;
    readonly none: number;
  }): void;
  axisLabel(value: number, text: string, color: string): void;
  text(x: number, y: number, text: string, look: TextLook): void;
}
export interface Pane {
  addLayer(layer: Layer): () => void;
  addElement(element: HTMLElement, place: (frame: Frame, crosshair: {
    readonly y: number;
    readonly value: number;
  } | null) => {
    x: number;
    y: number;
  } | null): () => void;
  format(value: number): string;
  remove(): void;
}
export interface PlaceRules {
  readonly [OURS]: 'places';
}
export interface PointerAt {
  readonly x: number;
  readonly y: number;
  readonly value: number;
  readonly reach: number;
  readonly touch: boolean;
  readonly index: number;
  readonly shift: boolean;
  readonly ctrl: boolean;
  readonly alt: boolean;
}
export type PriceLabels = 'price' | 'percent' | 'index';
export interface Readout {
  readonly symbol: string;
  readonly interval: Interval;
  readonly bar: Readonly<Bar>;
  readonly time: string;
  readonly selected: boolean;
  readonly direction: Direction;
  readonly prices: {
    readonly open: string;
    readonly high: string;
    readonly low: string;
    readonly close: string;
  };
  readonly last: {
    readonly price: number;
    readonly text: string;
    readonly time: number;
  };
  readonly live: boolean;
  readonly notices: readonly string[];
  readonly rows: readonly {
    readonly key: string;
    readonly pane: number;
    readonly label: string;
    readonly values: readonly {
      readonly text: string;
      readonly color: string;
      readonly late?: boolean;
    }[];
    readonly note?: {
      readonly text: string;
      readonly kind: 'quiet' | 'error';
    };
  }[];
}
export type ReadyApis<E extends ModuleEntry> = { readonly [M in Named<E> as M['name']]: M['api']; };
export interface RelativeLabels {
  readonly name: Exclude<PriceLabels, 'price'>;
  readonly [OURS]: 'labels';
}
export interface SavedChart<E extends ModuleEntry = any> {
  readonly layout?: SavedModules<E> | undefined;
  readonly person?: SavedModules<E> | undefined;
}
export type SavedModules<E extends ModuleEntry = any> = { readonly [M in WithTable<E> as M['name']]?: { readonly [Key in keyof M['set']]?: M['set'][Key] | undefined; } | undefined; };
export type ScaleName = 'linear' | 'logarithmic';
export interface ScaleSetting {
  readonly logarithm?: Logarithm | undefined;
  readonly labels?: RelativeLabels | undefined;
  readonly since?: string | undefined;
}
export type Setting<T> = (Kept<T> | FieldFor<T>) & {
  readonly home?: Home | undefined;
};
export type SettingName<E extends ModuleEntry> = ModuleEntry extends E ? string : NameIn<WithTable<E>>;
export interface SettingsApi<Set extends object> {
  readonly now: Readonly<Set>;
  readonly from: ModuleSettings<Set>['from'];
  watch(listener: () => void): () => void;
  set(changes: Changes<Set>, home?: Home): void;
  update(changes: Changes<Set>): void;
}
export interface SymbolInfo {
  id: string;
  name: string;
  tickSize: number;
  timezone: string;
  intervals: readonly Interval[];
  currency?: string | undefined;
  delayed?: number | boolean | 'end-of-day' | undefined;
  hours?: TradingHours | undefined;
}
export interface TakenInput {
  end(): void;
  cross(at: {
    readonly index: number;
    readonly value: number;
  } | null): void;
}
export interface TextLook {
  readonly color: string;
  readonly size?: number | undefined;
  readonly align?: 'left' | 'center' | 'right' | undefined;
  readonly background?: string | undefined;
}
export interface Theme {
  background: string;
  grid: string;
  text: string;
  up: string;
  down: string;
  crosshair: string;
  fontFamily: string;
  controls?: {
    popover?: string | undefined;
    border?: string | undefined;
    input?: string | undefined;
    accent?: string | undefined;
    accentForeground?: string | undefined;
    primary?: string | undefined;
    primaryForeground?: string | undefined;
    mutedForeground?: string | undefined;
    ring?: string | undefined;
    destructive?: string | undefined;
    radius?: number | undefined;
    glass?: {
      opacity: number;
      blur: number;
    } | false | undefined;
  } | undefined;
  defaults?: Pick<ChartOptions, 'candles' | 'grid' | 'lastPrice'> | undefined;
}
export interface TitledEntry<M> {
  readonly title: string;
  load(): Promise<M>;
}
export type TradingHours = '24/7' | {
  readonly week: { readonly [Day in Weekday]?: readonly string[] | undefined; };
  readonly exceptions?: Readonly<Record<string, readonly string[]>> | undefined;
};
export type Weekday = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';
export interface WholeChart {
  readonly settings: {
    watchTables(listener: (tables: readonly ModuleTable[]) => void): void;
  };
  hold(run: () => void): void;
  readonly saving: {
    readonly now: SavedChart;
    open(saved: SavedChart): void;
    watch(listener: (saved: SavedChart, before: SavedChart) => void, isNew?: IsNewChart): void;
    readonly isNew: IsNewChart | undefined;
  };
  readonly isTelling: boolean;
  afterHold(run: () => void): void;
}
export function createChart<const E extends ModuleEntry = AnyModule | (() => any) | {
  title: string;
  load(): any;
}>(container: HTMLElement, options: ChartOptions<E>): NoInfer<Chart<E>>;
// Not exported by @candlespan/core, but part of the types above:
const OURS: unique symbol;
type Attached<Api> = unknown extends Api ? NoApi | WithApi<Api> : [Api] extends [never] ? NoApi : WithApi<Api>;
type FieldFor<T> = IsAny_2<T> extends true ? Field : [T] extends [number] ? Extract<Field, {
  default: number;
}> : [T] extends [boolean] ? Extract<Field, {
  default: boolean;
}> : [T] extends [string] ? string extends T ? Extract<Field, {
  type: 'color' | 'text';
}> | ChoiceField<string> : ChoiceField<T> : never;
type IsAny<T> = 0 extends 1 & T ? true : false;
type IsAny_2<T> = 0 extends 1 & T ? true : false;
type ModuleOf<E> = E extends AnyModule ? E : E extends (() => Promise<infer M>) | {
  load(): Promise<infer M>;
} ? M : never;
type NameIn<T> = T extends {
  name: infer Name extends string;
  set: infer Set;
} ? `${Name}.${keyof Set & string}` : never;
type Named<E> = IsAny<E> extends true ? {
  name: string;
  api: any;
} : E extends unknown ? NamedModule<ModuleOf<E>> : never;
type NamedModule<M> = M extends ChartModule<infer Name, infer Api, any> ? string extends Name ? never : IsAny<Api> extends true ? {
  name: Name;
  api: Api;
} : unknown extends Api ? never : [Api] extends [never] ? never : {
  name: Name;
  api: Api;
} : never;
type NoApi = void | (() => void);
type PriceName = 'open' | 'high' | 'low' | 'close' | 'median' | 'typical' | 'mean';
type TableOf<M> = M extends {
  readonly name: infer Name extends string;
  attach(chart: ModuleChart<infer Set>): unknown;
} ? string extends Name ? never : IsAny<Set> extends true ? {
  name: Name;
  set: any;
} : keyof Set extends never ? never : {
  name: Name;
  set: Set;
} : never;
type WithApi<Api> = {
  api: Api;
  cleanup?: (() => void) | undefined;
};
type WithTable<E> = IsAny<E> extends true ? {
  name: string;
  set: any;
} : E extends unknown ? TableOf<ModuleOf<E>> : never;
```

## @candlespan/core/hit-list

```ts
export { HitList } from '@candlespan/core'
export { HitQuestion } from '@candlespan/core'
export { OpenHitList } from '@candlespan/core'
export const hitList: HitList;
```

## @candlespan/core/legend-rows

```ts
export { LegendRow } from '@candlespan/core'
export { LegendRows } from '@candlespan/core'
export function legendRows(row: (index: number) => LegendRow | null | undefined): LegendRows;
```

## @candlespan/core/links

```ts
export { ChartLink } from '@candlespan/core'
export { CrosshairAt } from '@candlespan/core'
export { LinkRules } from '@candlespan/core'
export const links: LinkRules;
```

## @candlespan/core/places

```ts
export { PlaceRules } from '@candlespan/core'
export const places: PlaceRules;
```

## @candlespan/core/other-symbols

```ts
export { OtherSymbol } from '@candlespan/core'
export { OtherSymbolRules } from '@candlespan/core'
export const otherSymbols: OtherSymbolRules;
export function pricesAt(bars: readonly Bar[], other: readonly Bar[], about: {
  readonly interval: Interval;
  readonly timezone: string;
}): (index: number) => number | null;
```

## @candlespan/core/point-input

```ts
export { InputRules } from '@candlespan/core'
export interface PointInput {
  readonly cursor?: string | undefined;
  move?(at: PointerAt | null, frame: Frame): void;
  press(at: PointerAt, frame: Frame): void;
  drag?(at: PointerAt, frame: Frame): Hold | null;
  cancel(reason: string): void;
}
export { TakenInput } from '@candlespan/core'
export function pointInput(input: PointInput): InputRules;
```

## @candlespan/core/storage

```ts
export interface AlertsHere extends Required<AlertSource> {
  readonly onlyHere: true;
  fire(item: Alert, fired: Fired): Promise<AlertList | null>;
}
export { LastView } from '@candlespan/core'
export interface LayoutsHere {
  readonly all: TextsHere & {
    names(): readonly string[];
    watch(changed: () => void): () => void;
  };
  readonly tab: TextsHere;
  readonly page?: PageHere | undefined;
  readonly before?: ((chart: string) => {
    readonly saved: SavedChart;
    readonly last: LastView | null;
  }) | undefined;
}
export interface LocalScripts {
  readonly storage: Required<Omit<ScriptStorage, 'waiting'>>;
  readonly unsent: Unsent<UnsavedText>;
  readonly crashNote: NonNullable<InTheBrowser['crashNote']>;
}
export { SavedChart } from '@candlespan/core'
export interface SavedHere {
  readonly saved: SavedChart;
  readonly save: (saved: SavedChart, before: SavedChart) => void;
  readonly last: LastView | null;
  readonly moved: (state: Pick<ChartState, 'symbol' | 'interval' | 'barWidth'>) => void;
}
export function copyScripts(user: string, to: ScriptStorage): ScriptStorage;
export function localAlerts({ user, feed }: {
  readonly user: string;
  readonly feed: string;
}): AlertsHere;
export const localLayouts: (user: string) => LayoutsHere;
export const localSaved: (user: string, chart: string) => SavedHere;
export const localScripts: (user: string) => LocalScripts;
export const removeLocalData: (user: string) => Promise<void>;
export const together: <T extends SavedChart>(before: T, mine: T, theirs: T) => T;
// Not exported by @candlespan/core/storage, but part of the types above:
interface AlertSource {
  getAlerts(signal: AbortSignal): AlertList | Promise<AlertList>;
  save?(change: AlertChange, signal: AbortSignal): AlertAnswer | Promise<AlertAnswer>;
  watch?(changed: () => void, lost: () => void): () => void;
}
interface EarlierText {
  readonly version: number;
  readonly at: number;
  readonly source: string;
}
interface InTheBrowser {
  sandbox: string;
  crashNote?: {
    read(): string | null;
    write(note: string | null): void;
  } | undefined;
}
interface IndicatorDefinition<Id extends string = string, D extends InputDefinitions = InputDefinitions> {
  readonly id: Id;
  readonly name: string;
  readonly description?: string | undefined;
  readonly keywords?: readonly string[] | undefined;
  readonly icon?: string | undefined;
  readonly group?: string | undefined;
  readonly inputs: D;
  readonly pane: 'main' | 'own';
  readonly range?: {
    readonly min: number;
    readonly max: number;
  } | undefined;
  readonly levels?: readonly number[] | undefined;
  readonly decimals?: number | undefined;
  readonly plots: Readonly<Record<string, Plot>>;
  readonly fills?: readonly PlotFill[] | undefined;
}
interface PageHere {
  watch(seen: (isSeen: boolean) => void): () => void;
  whenFree(run: () => void): void;
}
interface PlotFill<Input extends string = string> {
  readonly between: readonly [plot: string, other: string];
  readonly color: Input;
  readonly below?: Input | undefined;
  readonly opacity?: Input | undefined;
}
interface Program {
  readonly format: 1;
  readonly version: number;
  readonly code: string;
  readonly definition: Omit<IndicatorDefinition, 'id' | 'name'> & {
    readonly history?: 'all' | undefined;
  };
}
interface ReadStorage {
  load(signal: AbortSignal): Promise<ScriptList>;
  watch?: ((changed: () => void) => () => void) | undefined;
}
interface Scaled {
  readonly scales?: boolean | undefined;
}
interface ScriptStorage extends ReadStorage {
  onlyHere?: boolean | undefined;
  waiting?: (() => WaitingScripts) | undefined;
  save(script: StoredScript): Promise<StoreAnswer>;
  remove?: ((id: ScriptId, versionId: string) => Promise<StoreAnswer>) | undefined;
  earlier?: ((id: ScriptId, signal: AbortSignal) => Promise<readonly EarlierText[]>) | undefined;
}
interface Shifted<Input extends string> {
  readonly ahead?: number | Input | undefined;
  readonly back?: number | Input | undefined;
}
interface ShownText {
  readonly text: string;
  readonly values?: Readonly<Record<string, string | number>> | undefined;
}
interface StoredScript {
  readonly id: ScriptId;
  readonly version: number;
  readonly versionId: string;
  readonly basedOn: string | null;
  readonly name: string;
  readonly author?: string | undefined;
  readonly source: string | null;
  readonly program: Program | null;
  readonly runningSource?: string | undefined;
}
interface TextsHere {
  read(name: string): string | null;
  write(name: string, text: string | null): void;
}
interface UnsavedText {
  readonly source: string;
  readonly basedOn: string | null;
}
interface Unsent<Entry> {
  read(): Readonly<Record<string, Entry>>;
  write(key: string, entry: Entry | null): void;
}
interface WaitingScripts {
  readonly ids: readonly ScriptId[];
  readonly problem: ShownText | null;
}
type Alert = AlertFields & Readonly<{
  id: string;
  symbolId: string;
  fired: Fired | null;
  rev?: number | undefined;
  tickSize?: number | undefined;
  bar?: AlertBar | undefined;
}>;
type AlertAnswer = AlertList | {
  readonly refused: {
    readonly text: string;
  };
} | void;
type AlertBar = Readonly<{
  time: number;
  interval: Interval;
  open: number;
}>;
type AlertChange = Readonly<{
  requestId: string;
  id: string;
}> & (Readonly<{
  kind: 'create';
  value: AlertFields & Readonly<{
    symbolId: string;
    tickSize?: number | undefined;
    bar?: AlertBar | undefined;
  }>;
}> |
Readonly<{
  kind: 'change';
  value: AlertFields & Readonly<{
    bar?: AlertBar | undefined;
  }>;
  basedOn: number | undefined;
}> | Readonly<{
  kind: 'remove';
  basedOn: number | undefined;
}>);
type AlertFields = Readonly<{
  rule: PriceRule;
  text: string;
  paused: boolean;
  channels: readonly string[];
}>;
type AlertList = Readonly<{
  alerts: readonly AlertRow[];
  rev?: number | undefined;
}>;
type AlertRow = Pick<Alert, 'id' | 'symbolId' | 'rule' | 'rev' | 'tickSize' | 'bar'> & Partial<Pick<Alert, 'text' | 'paused' | 'channels' | 'fired'>>;
type Crossing = 'reaches' | 'up' | 'down';
type Fired = Readonly<{
  time: number;
  price: number;
}>;
type InputDefinition = Extract<Field, {
  type: 'integer' | 'number' | 'color' | 'switch' | 'choice' | 'source';
}>;
type InputDefinitions = Readonly<Record<string, InputDefinition>>;
type Plot<Input extends string = string> = ({
  readonly type: 'line';
  readonly color: Input;
  readonly width?: Input | undefined;
} & Shifted<Input> & Scaled) | ({
  readonly type: 'points';
  readonly color: Input;
  readonly width?: Input | undefined;
} & Shifted<Input> & Scaled) |
{
  readonly type: 'mark';
  readonly color: Input;
  readonly place: 'above' | 'below';
  readonly back?: number | Input | undefined;
} |
{
  readonly type: 'columns';
  readonly color?: Input | undefined;
};
type PriceRule = Readonly<{
  kind: 'price';
  price: number;
  when: Crossing;
}>;
type ScriptId = `script:${string}`;
type ScriptList = readonly StoredScript[] | {
  readonly refused: ShownText;
  readonly scripts?: readonly StoredScript[] | undefined;
};
type StoreAnswer = 'done' | {
  readonly newer: StoredScript | null;
} | {
  readonly refused: ShownText;
};
```

## @candlespan/core/theme

```ts
export { ChartModule } from '@candlespan/core'
export { Theme } from '@candlespan/core'
export interface ThemesApi<Name extends string> {
  readonly now: Name | null;
  use(name: Name): Promise<void>;
}
export interface ThemesOptions<Name extends string> {
  readonly available: Readonly<Record<Name, Theme | LoadTheme>>;
  readonly initial: NoInfer<Name>;
  readonly background?: string | undefined;
}
export const dark: Theme;
export const greenRed: Readonly<{
  dark: Readonly<{
    up: "#3cc492";
    down: "#f0697a";
  }>;
  light: Readonly<{
    up: "#087a59";
    down: "#c42c3f";
  }>;
}>;
export const light: Theme;
export function theme(theme: Theme): ChartModule;
export function themes<const Name extends string>(options: ThemesOptions<Name>): ChartModule<'themes', ThemesApi<Name>>;
// Not exported by @candlespan/core/theme, but part of the types above:
type LoadTheme = () => Promise<Theme>;
```

## @candlespan/core/theme/ledger

```ts
export { dark } from '@candlespan/core/theme'
export { light } from '@candlespan/core/theme'
```

## @candlespan/core/custom-button

```ts
export interface ButtonChart extends Pick<ModuleChart, 'text' | 'update'> {
  readonly state: ChartState;
}
export type ButtonLook = 'quiet' | 'primary';
export interface ButtonOptions {
  label: string;
  icon?: string | undefined;
  iconOnly?: boolean | undefined;
  place?: ControlPlace | undefined;
  look?: ButtonLook | undefined;
  disabled?: boolean | undefined;
}
export { ChartModule } from '@candlespan/core'
export interface CustomButtonApi {
  update(changes: Partial<Omit<CustomButtonOptions, 'name'>>): void;
  focus(): void;
}
export interface CustomButtonOptions<Name extends string = string> extends ButtonOptions {
  name: Name;
  onPress(chart: ButtonChart, signal: AbortSignal): unknown;
  pressed?: boolean | undefined;
}
export function customButton<const Name extends string>({ name, ...options }: CustomButtonOptions<Name>): ChartModule<Name, CustomButtonApi>;
// Not exported by @candlespan/core/custom-button, but part of the types above:
type ControlPlace = 'top' | 'end' | HTMLElement;
```

## @candlespan/core/custom-panel

```ts
export { ButtonLook } from '@candlespan/core/custom-button'
export { ButtonOptions } from '@candlespan/core/custom-button'
export { ChartModule } from '@candlespan/core'
export type Content = (element: HTMLElement, chart: CustomChart) => (() => void) | void;
export interface CustomChart {
  readonly state: ChartState;
  watch(listener: (state: ChartState) => void): () => void;
  watchReadout(listener: (readout: Readout | null) => void): () => void;
  update(changes: {
    symbol?: string;
    interval?: Interval;
  }): void;
  onCleanup(cleanup: () => void): void;
  text(english: string, values?: Record<string, string | number>): string;
  readonly signal: AbortSignal;
  close(): void;
  fail(error: unknown): void;
}
export interface CustomPanelApi {
  readonly isOpen: boolean;
  open(): void;
  close(): void;
  update(changes: Partial<Omit<CustomPanelOptions, 'name' | 'open'>>): void;
}
export interface CustomPanelOptions<Name extends string = string> extends ContentOptions {
  name: Name;
  place?: 'side' | HTMLElement | undefined;
  open?: boolean | undefined;
}
export function customPanel<const Name extends string>({ name, open: isOpenAtFirst, ...first }: CustomPanelOptions<Name>): ChartModule<Name, CustomPanelApi>;
// Not exported by @candlespan/core/custom-panel, but part of the types above:
interface ContentOptions {
  title: string;
  content: Content;
  button?: Partial<ButtonOptions> | false | undefined;
  width?: number | undefined;
  keep?: boolean | undefined;
  onOpenChange?: ((open: boolean) => void) | undefined;
}
```

## @candlespan/core/custom-dialog

```ts
export { ButtonLook } from '@candlespan/core/custom-button'
export { ButtonOptions } from '@candlespan/core/custom-button'
export { ChartModule } from '@candlespan/core'
export { Content } from '@candlespan/core/custom-panel'
export { CustomChart } from '@candlespan/core/custom-panel'
export interface CustomDialogApi {
  readonly isOpen: boolean;
  open(): void;
  close(): void;
  update(changes: Partial<Omit<CustomDialogOptions, 'name'>>): void;
}
export interface CustomDialogOptions<Name extends string = string> extends ContentOptions {
  name: Name;
  beforeClose?: (() => boolean | void | Promise<boolean | void>) | undefined;
}
export function customDialog<const Name extends string>({ name, ...first }: CustomDialogOptions<Name>): ChartModule<Name, CustomDialogApi>;
```

## @candlespan/core/built-intervals

```ts
export type BuiltFrom = Readonly<Record<Interval, Interval | undefined>>;
export { Datafeed } from '@candlespan/core'
export { Interval } from '@candlespan/core'
export function builtIntervals(datafeed: Datafeed, from: BuiltFrom): Datafeed;
```

## @candlespan/core/view

```ts
export { ChartModule } from '@candlespan/core'
export interface ChartPress {
  readonly time: number | null;
  readonly approximate: boolean;
  readonly price: number | null;
  readonly bar: Readonly<Bar> | null;
  readonly pane: number;
  readonly clientX: number;
  readonly clientY: number;
  readonly touch: boolean;
}
export interface LoadedBars {
  readonly symbol: string;
  readonly interval: ChartState['interval'];
  readonly bars: readonly Readonly<Bar>[];
  readonly complete: boolean;
}
export interface ShownPrices {
  readonly low: number;
  readonly high: number;
  readonly isAuto: boolean;
}
export interface ShownTimes {
  readonly from: number;
  readonly to: number;
  readonly rightBars: number;
}
export interface ViewApi {
  update(changes: Partial<ViewOptions>): void;
  readonly times: {
    readonly now: ShownTimes | null;
    set(times: WantedTimes): Promise<boolean>;
    watch(listener: (now: ShownTimes | null) => void): () => void;
  };
  readonly prices: {
    readonly now: ShownPrices | null;
    set(prices: WantedPrices): void;
    watch(listener: (now: ShownPrices | null) => void): () => void;
  };
  readonly bars: {
    readonly now: LoadedBars | null;
    watch(listener: (now: LoadedBars | null, changedFrom: number) => void): () => void;
  };
}
export interface ViewOptions {
  readonly onPress?: ((press: ChartPress) => void) | undefined;
}
export type WantedPrices = {
  readonly low: number;
  readonly high: number;
  readonly isAuto?: boolean | undefined;
} | {
  readonly isAuto: boolean;
  readonly low?: undefined;
  readonly high?: undefined;
};
export interface WantedTimes {
  readonly from: string | number;
  readonly to?: string | number | undefined;
  readonly rightBars?: number | undefined;
}
export function view(options?: ViewOptions): ChartModule<'view', ViewApi>;
```

## @candlespan/core/i18n

```ts
export { ChartModule } from '@candlespan/core'
export { Language } from '@candlespan/core'
export function language(first: Language, ...more: readonly Language[]): ChartModule;
```

## @candlespan/core/i18n/de

```ts
export { Language } from '@candlespan/core'
export const de: Language;
```

## @candlespan/core/i18n/es

```ts
export { Language } from '@candlespan/core'
export const es: Language;
```

## @candlespan/core/i18n/fr

```ts
export { Language } from '@candlespan/core'
export const fr: Language;
```

## @candlespan/core/i18n/it

```ts
export { Language } from '@candlespan/core'
export const it: Language;
```

## @candlespan/core/i18n/ja

```ts
export { Language } from '@candlespan/core'
export const ja: Language;
```

## @candlespan/core/i18n/ko

```ts
export { Language } from '@candlespan/core'
export const ko: Language;
```

## @candlespan/core/i18n/pl

```ts
export { Language } from '@candlespan/core'
export type LibraryText = keyof typeof polish.texts;
export function checkTexts(texts: Readonly<Record<string, string>>, own?: readonly unknown[]): string[];
export const pl: Language;
// Not exported by @candlespan/core/i18n/pl, but part of the types above:
const polish: Readonly<{
  locale: "pl";
  texts: Readonly<{ /* all texts */ }>;
}>;
```

## @candlespan/core/i18n/pt-BR

```ts
export { Language } from '@candlespan/core'
export const ptBR: Language;
```

## @candlespan/core/i18n/ru

```ts
export { Language } from '@candlespan/core'
export const ru: Language;
```

## @candlespan/core/i18n/tr

```ts
export { Language } from '@candlespan/core'
export const tr: Language;
```

## @candlespan/core/i18n/zh-CN

```ts
export { Language } from '@candlespan/core'
export const zhCN: Language;
```
