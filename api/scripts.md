# @candlespan/scripts

## @candlespan/scripts

```ts
export { ChartError } from '@candlespan/core'
export interface EarlierText {
  readonly version: number;
  readonly at: number;
  readonly source: string;
}
export interface InTheBrowser {
  sandbox: string;
  crashNote?: {
    read(): string | null;
    write(note: string | null): void;
  } | undefined;
}
export type NotStored =
{
  readonly type: 'newer';
  readonly script: StoredScript | null;
} |
{
  readonly type: 'failed';
  readonly problem: ShownText;
};
export interface Program {
  readonly format: 1;
  readonly version: number;
  readonly code: string;
  readonly definition: Omit<IndicatorDefinition, 'id' | 'name'> & {
    readonly history?: 'all' | undefined;
  };
}
export interface ReadStorage {
  load(signal: AbortSignal): Promise<ScriptList>;
  watch?: ((changed: () => void) => () => void) | undefined;
}
export type RemoveResult = {
  readonly type: 'removed';
  undo(): Promise<{
    readonly type: 'back';
  } | NotStored>;
} | NotStored;
export type SaveResult =
{
  readonly type: 'saved';
  readonly script: StoredScript;
  readonly problems: readonly ScriptProblem[];
} | NotStored;
export interface ScriptEditing {
  create(source: string, isExample?: boolean): ScriptId;
  write(id: ScriptId, source: string | null, madeFrom?: string | null): void;
  save(id: ScriptId, trial: Trial): Promise<SaveResult>;
  remove(id: ScriptId): Promise<RemoveResult>;
  earlier(id: ScriptId, signal: AbortSignal): Promise<readonly EarlierText[]>;
}
export interface ScriptError {
  readonly id: ScriptId;
  readonly version: number;
  readonly line: number | null;
  readonly text: string;
  readonly symbol: string;
  readonly interval: Interval;
}
export type ScriptId = `script:${string}`;
export interface ScriptLimits {
  run?: number | undefined;
  lag?: number | undefined;
  bars?: number | undefined;
}
export type ScriptList = readonly StoredScript[] | {
  readonly refused: ShownText;
  readonly scripts?: readonly StoredScript[] | undefined;
};
export interface ScriptProblem extends ShownText {
  readonly line: number | null;
  readonly column: number | null;
}
export interface ScriptStorage extends ReadStorage {
  onlyHere?: boolean | undefined;
  waiting?: (() => WaitingScripts) | undefined;
  save(script: StoredScript): Promise<StoreAnswer>;
  remove?: ((id: ScriptId, versionId: string) => Promise<StoreAnswer>) | undefined;
  earlier?: ((id: ScriptId, signal: AbortSignal) => Promise<readonly EarlierText[]>) | undefined;
}
export interface Scripts extends IndicatorSource<ScriptId>, ScriptEditing {
  readonly state: ScriptsState;
  inChart(chart: Owner): PartsInChart<ScriptId>;
  update(options: Partial<ScriptsBase & Pick<InTheBrowser, 'crashNote'>>): void;
  destroy(): void;
}
export type ScriptsOptions = ScriptsBase & InTheBrowser & (OnlyShown | Writing);
export interface ScriptsState extends SourceState<ScriptId> {
  readonly scripts: readonly StoredScript[];
  readonly sandbox: 'not started' | 'starting' | 'ready' | 'unavailable';
  readonly unsaved: Readonly<Record<ScriptId, UnsavedText>>;
  readonly keepsUnsaved: boolean;
  readonly onlyHere: boolean;
  readonly waiting: WaitingScripts | null;
  readonly canRemove: boolean;
  readonly hasEarlier: boolean;
}
export type StoreAnswer = 'done' | {
  readonly newer: StoredScript | null;
} | {
  readonly refused: ShownText;
};
export interface StoredScript {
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
export type Trial = About & Pick<LaterRequest, 'bars'>;
export interface UnsavedText {
  readonly source: string;
  readonly basedOn: string | null;
}
export interface Unsent<Entry> {
  read(): Readonly<Record<string, Entry>>;
  write(key: string, entry: Entry | null): void;
}
export interface WaitingScripts {
  readonly ids: readonly ScriptId[];
  readonly problem: ShownText | null;
}
export interface Writing {
  storage: ScriptStorage;
  unsent: Unsent<UnsavedText> | null;
}
export const scripts: (options: ScriptsOptions) => Scripts;
// Not exported by @candlespan/scripts, but part of the types above:
interface About {
  readonly complete: boolean;
  readonly symbol: Readonly<SymbolInfo>;
  readonly interval: Interval;
  readonly barsOf?: ((rules: OtherSymbolRules, symbol: string) => readonly (Bar | null)[]) | undefined;
}
interface IndicatorDefinition<Id extends string = string, D extends InputDefinitions_2 = InputDefinitions_2> {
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
interface IndicatorSource<Id extends string = string> {
  readonly prefix: string;
  readonly state: SourceState<Id>;
  watch(listener: () => void): () => void;
  reload(): void;
  inChart?(chart: Owner): PartsInChart<Id>;
}
interface LaterIndicator<Id extends string = string, D extends InputDefinitions_2 = InputDefinitions_2> extends IndicatorDefinition<Id, D>, Rules<D> {
  readonly credit?: ShownText | undefined;
  readonly runs?: 'close' | 'price' | undefined;
  readonly lag?: number | undefined;
  run(request: LaterRequest<D>, signal: AbortSignal): Promise<LaterAnswer>;
}
interface LaterRequest<D extends InputDefinitions_2 = InputDefinitions_2> extends About {
  readonly bars: readonly Bar[];
  readonly inputs: WithoutColors<D>;
  readonly known?: number | undefined;
  readonly pressed?: boolean | undefined;
}
interface OnlyShown {
  storage: ReadStorage;
  unsent?: undefined;
}
interface PartsInChart<Id extends string = string> {
  add?(id: Id): void;
  inputsOf?(id: Id): readonly InputValues[];
  open?(id?: Id): void;
  canOpen?(id: Id): boolean;
}
interface PlotFill<Input extends string = string> {
  readonly between: readonly [plot: string, other: string];
  readonly color: Input;
  readonly below?: Input | undefined;
  readonly opacity?: Input | undefined;
}
interface Rules<D extends InputDefinitions_2 = InputDefinitions_2> {
  validate?(inputs: InputValuesOf<D>): string | null;
  read?(saved: Readonly<Record<string, unknown>>): Readonly<Record<string, unknown>>;
}
interface Scaled {
  readonly scales?: boolean | undefined;
}
interface ScriptsBase {
  blocked?: readonly ScriptId[] | 'all' | undefined;
  limits?: ScriptLimits | undefined;
  runs?: 'close' | 'price' | undefined;
  title?: string | undefined;
  onScriptError?: ((error: ScriptError) => void) | undefined;
  onError?: ((error: ChartError) => void) | undefined;
}
interface Shifted<Input extends string> {
  readonly ahead?: number | Input | undefined;
  readonly back?: number | Input | undefined;
}
interface SourceState<Id extends string = string> {
  readonly status: 'loading' | 'ready' | 'failed';
  readonly problem?: ShownText | undefined;
  readonly missing: ShownText;
  readonly versions?: Readonly<Record<string, {
    readonly versionId: string;
    readonly lastWorking?: boolean | undefined;
  }>> | undefined;
  readonly groups: readonly {
    readonly title: ShownText;
    readonly indicators: readonly LaterIndicator<Id>[];
    readonly unfinished?: readonly {
      readonly id: Id;
      readonly name: string;
      readonly note: ShownText;
    }[] | undefined;
  }[];
}
type InputDefinition_2 = Extract<Field, {
  type: 'integer' | 'number' | 'color' | 'switch' | 'choice' | 'source';
}>;
type InputDefinitions_2 = Readonly<Record<string, InputDefinition_2>>;
type InputValue = number | string | boolean;
type InputValues = Record<string, InputValue>;
type InputValuesOf<D extends InputDefinitions_2> = { readonly [Name in keyof D]: ValueOf_2<D[Name]>; };
type LaterAnswer = {
  readonly type: 'values';
  readonly values: Readonly<Record<string, PlotValues>>;
  readonly from?: number | undefined;
  readonly warmup: number;
  readonly note?: ShownText | undefined;
} |
{
  readonly type: 'more';
  readonly bars: number;
} |
{
  readonly type: 'problem';
  readonly problem: ShownText;
  readonly again: 'bars' | 'change' | 'press';
};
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
type PlotList = ArrayLike<number | null> | ArrayLike<string | null>;
type PlotValues = PlotList | {
  readonly values: PlotList;
  readonly colors: readonly (string | null)[];
};
type PriceName_2 = 'open' | 'high' | 'low' | 'close' | 'median' | 'typical' | 'mean';
type ValueOf_2<I extends InputDefinition_2> = I extends {
  type: 'integer' | 'number';
} ? number : I extends {
  type: 'switch';
} ? boolean : I extends {
  type: 'choice';
  options: readonly (infer Option)[];
} ? Option : I extends {
  type: 'source';
} ? PriceName_2 : string;
type WithoutColors<D extends InputDefinitions_2> = { readonly [Name in keyof D as D[Name]['type'] extends 'color' ? never : Name]: InputValuesOf<D>[Name]; };
```

## @candlespan/scripts/editor

```ts
export { ChartModule } from '@candlespan/core'
export interface ScriptEditorApi {
  readonly now: ScriptId | null;
  readonly isOpen: boolean;
  watch(listener: () => void): () => void;
  open(id?: ScriptId): void;
  close(): void;
}
export interface ScriptEditorOptions {
  readonly scripts: Scripts;
  monaco?: string | undefined;
  place?: 'side' | HTMLElement | undefined;
  examples?: readonly string[] | undefined;
  onExport?: ((file: ScriptFile) => void) | undefined;
}
export interface ScriptFile {
  readonly name: string;
  readonly text: string;
}
export { ScriptId } from '@candlespan/scripts'
export function scriptEditor(options: ScriptEditorOptions): ChartModule<'scriptEditor', ScriptEditorApi>;
```

## @candlespan/scripts/files

```ts
export interface FoundScripts {
  readonly scripts: readonly {
    readonly name: string;
    readonly source: string;
    readonly is?: 'saved' | 'worked' | undefined;
  }[];
  readonly left: readonly {
    readonly name: string;
    readonly problem: ShownText;
  }[];
}
export { ScriptFile } from '@candlespan/scripts/editor'
export { ScriptId } from '@candlespan/scripts'
export { Scripts } from '@candlespan/scripts'
export interface ScriptsJson {
  readonly type: 'candlespan scripts';
  readonly version: 1;
  readonly scripts: readonly {
    readonly name: string;
    readonly source: string;
    readonly saved?: string | undefined;
    readonly worked?: string | undefined;
  }[];
}
export interface ShownText {
  readonly text: string;
  readonly values?: Readonly<Record<string, string | number>> | undefined;
}
export function exportScripts({ state }: Pick<Scripts, 'state'>, id?: ScriptId): readonly ScriptFile[];
export function readScripts({ name, text }: ScriptFile): FoundScripts;
```

## @candlespan/scripts/run

```ts
export { Bar } from '@candlespan/core'
export { Interval } from '@candlespan/core'
export { Program } from '@candlespan/scripts'
export { ScriptId } from '@candlespan/scripts'
export interface ScriptRun {
  readonly symbol: SymbolInfo;
  readonly interval: Interval;
  readonly bars: readonly Bar[];
  readonly inputs?: Readonly<Record<string, number | string | boolean>> | undefined;
}
export type ScriptRunAnswer = {
  readonly type: 'values';
  readonly values: Readonly<Record<string, readonly (number | null)[] | readonly (string | null)[]>>;
  readonly colors: Readonly<Record<string, readonly (string | null)[]>>;
  readonly definition: Program['definition'] & {
    readonly name: string;
  };
} |
{
  readonly type: 'problem';
  readonly problem: ShownText;
  readonly line: number | null;
  readonly ofInputs?: boolean | undefined;
};
export { StoredScript } from '@candlespan/scripts'
export { SymbolInfo } from '@candlespan/core'
export function runWithoutSandbox({ code }: Pick<Program, 'format' | 'code'>, { symbol, interval, bars, inputs }: ScriptRun): ScriptRunAnswer;
```

## @candlespan/scripts/sdk

```ts
export interface ChoiceInput {
  readonly type: 'choice';
  readonly label: string;
  readonly options: readonly string[];
  readonly default: string;
  readonly labels?: Readonly<Record<string, string>> | undefined;
}
export interface ColorInput {
  readonly type: 'color';
  readonly label: string;
  readonly default: string;
}
export interface ColumnsPlot<Color extends string> {
  readonly type: 'columns';
  readonly color?: Color | undefined;
}
export type InputDefinition = NumberInput | ColorInput | SwitchInput | ChoiceInput | SourceInput;
export type InputDefinitions = Readonly<Record<string, InputDefinition>>;
export interface LinePlot<Color extends string, Size extends string> {
  readonly type: 'line';
  readonly color: Color;
  readonly width?: Size | undefined;
  readonly ahead?: number | Size | undefined;
  readonly back?: number | Size | undefined;
}
export interface MarkPlot<Color extends string, Size extends string> {
  readonly type: 'mark';
  readonly place: 'above' | 'below';
  readonly color: Color;
  readonly back?: number | Size | undefined;
}
export type MarkValue<Color extends string> =
  | string
  | null
  | { readonly text: string | null; readonly color?: Color | null | undefined };
export interface NumberInput {
  readonly type: 'integer' | 'number';
  readonly label: string;
  readonly default: number;
  readonly min?: number | undefined;
  readonly max?: number | undefined;
}
export type PlotValue<Color extends string> =
  | number
  | null
  | { readonly value: number | null; readonly color?: Color | null | undefined };
export interface PointsPlot<Color extends string, Size extends string> {
  readonly type: 'points';
  readonly color: Color;
  readonly width?: Size | undefined;
  readonly ahead?: number | Size | undefined;
  readonly back?: number | Size | undefined;
}
export type PriceName = 'open' | 'high' | 'low' | 'close' | 'median' | 'typical' | 'mean';
export interface Script<D extends InputDefinitions, P> {
  readonly name: string;
  readonly description?: string | undefined;
  readonly inputs: D;
  readonly pane?: 'main' | 'own' | undefined;
  readonly range?: { readonly min: number; readonly max: number } | undefined;
  readonly levels?: readonly number[] | undefined;
  readonly decimals?: number | undefined;
  readonly plots: P;
  readonly fills?: readonly ScriptFill<keyof P & string, ColorsOf<D>, NumbersOf<D>>[] | undefined;
  readonly history?: 'all' | undefined;
  validate?(inputs: Given<D>): string | null;
  start(
    inputs: Given<D>,
    market: ScriptMarket,
  ): (bar: ScriptBar) => {
    readonly [N in keyof P]: P[N] extends { type: 'mark' } ? MarkValue<ColorsOf<D>> : PlotValue<ColorsOf<D>>;
  };
}
export interface ScriptBar {
  readonly time: number;
  readonly open: number;
  readonly high: number;
  readonly low: number;
  readonly close: number;
  readonly volume: number;
  readonly median: number;
  readonly typical: number;
  readonly mean: number;
  readonly closed: boolean;
  readonly date: string;
  readonly hour: number;
  readonly minute: number;
  readonly weekday: number;
  readonly newDay: boolean;
  readonly newWeek: boolean;
  readonly newMonth: boolean;
}
export interface ScriptFill<Name extends string, Color extends string, Size extends string> {
  readonly between: readonly [plot: Name, other: Name];
  readonly color: Color;
  readonly below?: Color | undefined;
  readonly opacity?: Size | undefined;
}
export interface ScriptMarket {
  readonly symbol: string;
  readonly tickSize: number;
  readonly timezone: string;
  readonly interval: Interval_2;
}
export type ScriptPlot<Color extends string, Size extends string> =
  | LinePlot<Color, Size>
  | PointsPlot<Color, Size>
  | ColumnsPlot<Color>
  | MarkPlot<Color, Size>;
export interface SourceInput {
  readonly type: 'source';
  readonly label: string;
  readonly default: PriceName;
}
export interface SwitchInput {
  readonly type: 'switch';
  readonly label: string;
  readonly default: boolean;
}
export type ValueOf<I extends InputDefinition> = I extends { type: 'integer' | 'number' }
  ? number
  : I extends { type: 'switch' }
    ? boolean
    : I extends { type: 'choice'; options: readonly (infer Option)[] }
      ? Option
      : I extends { type: 'source' }
        ? PriceName
        : string;
export function atr(length: number): (bar: ScriptBar) => number;
export function barsAgo(): (condition: boolean) => number;
export function change(length?: number): (value: number) => number;
export function crosses(): (a: number, b: number) => boolean;
export function crossesAbove(): (a: number, b: number) => boolean;
export function crossesBelow(): (a: number, b: number) => boolean;
export function deviation(length: number): (value: number) => number;
export function ema(length: number): (value: number) => number;
export function highest(length: number): (value: number) => number;
export function keep(): (condition: boolean, value: number) => number;
export function lowest(length: number): (value: number) => number;
export function regression(length: number): (value: number) => number;
export function rsi(length: number): (value: number) => number;
export function script<
  const D extends InputDefinitions,
  const P extends { readonly [N in keyof P]: ScriptPlot<ColorsOf<D>, NumbersOf<D>> },
>(definition: Script<D, P>): Script<D, P>;
export function sma(length: number): (value: number) => number;
export function sum(length: number): (value: number) => number;
export function swingHigh(left: number, right: number): (value: number) => number;
export function swingLow(left: number, right: number): (value: number) => number;
export function total(): (value: number) => number;
export function trueRange(): (bar: ScriptBar) => number;
export function wilder(length: number): (value: number) => number;
export function wma(length: number): (value: number) => number;
// Not exported by @candlespan/scripts/sdk, but part of the types above:
type ColorsOf<D> = { [N in keyof D]: D[N] extends { type: 'color' } ? N : never }[keyof D] & string;
type Given<D extends InputDefinitions> = {
  readonly [N in keyof D as D[N] extends { type: 'color' } ? never : N]: ValueOf<D[N]>;
};
type Interval_2 = `${number}${'s' | 'm' | 'h' | 'D' | 'W' | 'M'}`;
type NumbersOf<D> = { [N in keyof D]: D[N] extends { type: 'integer' | 'number' } ? N : never }[keyof D] & string;
```

## @candlespan/scripts/script-globals

```ts
export interface Array<T> {
    length: number;
    toString(): string;
    toLocaleString(): string;
    pop(): T | undefined;
    push(...items: T[]): number;
    concat(...items: ConcatArray<T>[]): T[];
    concat(...items: (T | ConcatArray<T>)[]): T[];
    join(separator?: string): string;
    reverse(): T[];
    shift(): T | undefined;
    slice(start?: number, end?: number): T[];
    sort(compareFn?: (a: T, b: T) => number): this;
    splice(start: number, deleteCount?: number): T[];
    splice(start: number, deleteCount: number, ...items: T[]): T[];
    unshift(...items: T[]): number;
    indexOf(searchElement: T, fromIndex?: number): number;
    lastIndexOf(searchElement: T, fromIndex?: number): number;
    every<S extends T>(predicate: (value: T, index: number, array: T[]) => value is S, thisArg?: any): this is S[];
    every(predicate: (value: T, index: number, array: T[]) => unknown, thisArg?: any): boolean;
    some(predicate: (value: T, index: number, array: T[]) => unknown, thisArg?: any): boolean;
    forEach(callbackfn: (value: T, index: number, array: T[]) => void, thisArg?: any): void;
    map<U>(callbackfn: (value: T, index: number, array: T[]) => U, thisArg?: any): U[];
    filter<S extends T>(predicate: (value: T, index: number, array: T[]) => value is S, thisArg?: any): S[];
    filter(predicate: (value: T, index: number, array: T[]) => unknown, thisArg?: any): T[];
    reduce(callbackfn: (previousValue: T, currentValue: T, currentIndex: number, array: T[]) => T): T;
    reduce(callbackfn: (previousValue: T, currentValue: T, currentIndex: number, array: T[]) => T, initialValue: T): T;
    reduce<U>(callbackfn: (previousValue: U, currentValue: T, currentIndex: number, array: T[]) => U, initialValue: U): U;
    reduceRight(callbackfn: (previousValue: T, currentValue: T, currentIndex: number, array: T[]) => T): T;
    reduceRight(callbackfn: (previousValue: T, currentValue: T, currentIndex: number, array: T[]) => T, initialValue: T): T;
    reduceRight<U>(callbackfn: (previousValue: U, currentValue: T, currentIndex: number, array: T[]) => U, initialValue: U): U;
    [n: number]: T;
}
export var Array: ArrayConstructor;
export interface Array<T> {
    find<S extends T>(predicate: (value: T, index: number, obj: T[]) => value is S, thisArg?: any): S | undefined;
    find(predicate: (value: T, index: number, obj: T[]) => unknown, thisArg?: any): T | undefined;
    findIndex(predicate: (value: T, index: number, obj: T[]) => unknown, thisArg?: any): number;
    fill(value: T, start?: number, end?: number): this;
    copyWithin(target: number, start: number, end?: number): this;
}
export interface Array<T> {
    [Symbol.iterator](): ArrayIterator<T>;
    entries(): ArrayIterator<[number, T]>;
    keys(): ArrayIterator<number>;
    values(): ArrayIterator<T>;
}
export interface Array<T> {
    readonly [Symbol.unscopables]: {
        [K in keyof any[]]?: boolean;
    };
}
export interface Array<T> {
    includes(searchElement: T, fromIndex?: number): boolean;
}
export interface Array<T> {
    flatMap<U, This = undefined>(
        callback: (this: This, value: T, index: number, array: T[]) => U | ReadonlyArray<U>,
        thisArg?: This,
    ): U[];
    flat<A, D extends number = 1>(
        this: A,
        depth?: D,
    ): FlatArray<A, D>[];
}
export interface Array<T> {
    at(index: number): T | undefined;
}
export interface ArrayBuffer {
    readonly byteLength: number;
    slice(begin?: number, end?: number): ArrayBuffer;
}
export interface ArrayBuffer {
    readonly [Symbol.toStringTag]: "ArrayBuffer";
}
export type ArrayBufferLike = ArrayBufferTypes[keyof ArrayBufferTypes];
export interface ArrayBufferTypes {
    ArrayBuffer: ArrayBuffer;
}
export interface ArrayConstructor {
    new (arrayLength?: number): any[];
    new <T>(arrayLength: number): T[];
    new <T>(...items: T[]): T[];
    (arrayLength?: number): any[];
    <T>(arrayLength: number): T[];
    <T>(...items: T[]): T[];
    isArray(arg: any): arg is any[];
    readonly prototype: any[];
}
export interface ArrayConstructor {
    from<T>(arrayLike: ArrayLike<T>): T[];
    from<T, U>(arrayLike: ArrayLike<T>, mapfn: (v: T, k: number) => U, thisArg?: any): U[];
    of<T>(...items: T[]): T[];
}
export interface ArrayConstructor {
    from<T>(iterable: Iterable<T> | ArrayLike<T>): T[];
    from<T, U>(iterable: Iterable<T> | ArrayLike<T>, mapfn: (v: T, k: number) => U, thisArg?: any): U[];
}
export interface ArrayConstructor {
    readonly [Symbol.species]: ArrayConstructor;
}
export interface ArrayIterator<T> extends IteratorObject<T, BuiltinIteratorReturn, unknown> {
    [Symbol.iterator](): ArrayIterator<T>;
}
export interface ArrayLike<T> {
    readonly length: number;
    readonly [n: number]: T;
}
export type Awaited<T> = T extends null | undefined ? T :
    T extends object & { then(onfulfilled: infer F, ...args: infer _): any; } ?
        F extends ((value: infer V, ...args: infer _) => any) ?
            Awaited<V> :
        never :
    T;
export interface Boolean {
    valueOf(): boolean;
}
export var Boolean: BooleanConstructor;
export interface BooleanConstructor {
    new (value?: any): Boolean;
    <T>(value?: T): boolean;
    readonly prototype: Boolean;
}
export type BuiltinIteratorReturn = intrinsic;
export interface CallableFunction extends Function {
    apply<T, R>(this: (this: T) => R, thisArg: T): R;
    apply<T, A extends any[], R>(this: (this: T, ...args: A) => R, thisArg: T, args: A): R;
    call<T, A extends any[], R>(this: (this: T, ...args: A) => R, thisArg: T, ...args: A): R;
    bind<T>(this: T, thisArg: ThisParameterType<T>): OmitThisParameter<T>;
    bind<T, A extends any[], B extends any[], R>(this: (this: T, ...args: [...A, ...B]) => R, thisArg: T, ...args: A): (...args: B) => R;
}
export interface ConcatArray<T> {
    readonly length: number;
    readonly [n: number]: T;
    join(separator?: string): string;
    slice(start?: number, end?: number): T[];
}
export interface Error {
    name: string;
    message: string;
    stack?: string;
}
export var Error: ErrorConstructor;
export interface Error {
    cause?: unknown;
}
export interface ErrorConstructor {
    new (message?: string): Error;
    (message?: string): Error;
    readonly prototype: Error;
}
export interface ErrorConstructor {
    new (message?: string, options?: ErrorOptions): Error;
    (message?: string, options?: ErrorOptions): Error;
}
export interface ErrorOptions {
    cause?: unknown;
}
export type Exclude<T, U> = T extends U ? never : T;
export type Extract<T, U> = T extends U ? T : never;
export type FlatArray<Arr, Depth extends number> = {
    done: Arr;
    recur: Arr extends ReadonlyArray<infer InnerArr> ? FlatArray<InnerArr, [-1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20][Depth]>
        : Arr;
}[Depth extends -1 ? "done" : "recur"];
export interface Float64Array<TArrayBuffer extends ArrayBufferLike = ArrayBufferLike> {
    readonly BYTES_PER_ELEMENT: number;
    readonly buffer: TArrayBuffer;
    readonly byteLength: number;
    readonly byteOffset: number;
    copyWithin(target: number, start: number, end?: number): this;
    every(predicate: (value: number, index: number, array: this) => unknown, thisArg?: any): boolean;
    fill(value: number, start?: number, end?: number): this;
    filter(predicate: (value: number, index: number, array: this) => any, thisArg?: any): Float64Array<ArrayBuffer>;
    find(predicate: (value: number, index: number, obj: this) => boolean, thisArg?: any): number | undefined;
    findIndex(predicate: (value: number, index: number, obj: this) => boolean, thisArg?: any): number;
    forEach(callbackfn: (value: number, index: number, array: this) => void, thisArg?: any): void;
    indexOf(searchElement: number, fromIndex?: number): number;
    join(separator?: string): string;
    lastIndexOf(searchElement: number, fromIndex?: number): number;
    readonly length: number;
    map(callbackfn: (value: number, index: number, array: this) => number, thisArg?: any): Float64Array<ArrayBuffer>;
    reduce(callbackfn: (previousValue: number, currentValue: number, currentIndex: number, array: this) => number): number;
    reduce(callbackfn: (previousValue: number, currentValue: number, currentIndex: number, array: this) => number, initialValue: number): number;
    reduce<U>(callbackfn: (previousValue: U, currentValue: number, currentIndex: number, array: this) => U, initialValue: U): U;
    reduceRight(callbackfn: (previousValue: number, currentValue: number, currentIndex: number, array: this) => number): number;
    reduceRight(callbackfn: (previousValue: number, currentValue: number, currentIndex: number, array: this) => number, initialValue: number): number;
    reduceRight<U>(callbackfn: (previousValue: U, currentValue: number, currentIndex: number, array: this) => U, initialValue: U): U;
    reverse(): this;
    set(array: ArrayLike<number>, offset?: number): void;
    slice(start?: number, end?: number): Float64Array<ArrayBuffer>;
    some(predicate: (value: number, index: number, array: this) => unknown, thisArg?: any): boolean;
    sort(compareFn?: (a: number, b: number) => number): this;
    subarray(begin?: number, end?: number): Float64Array<TArrayBuffer>;
    toLocaleString(): string;
    toString(): string;
    valueOf(): this;
    [index: number]: number;
}
export var Float64Array: Float64ArrayConstructor;
export interface Float64Array<TArrayBuffer extends ArrayBufferLike> {
}
export interface Float64Array<TArrayBuffer extends ArrayBufferLike> {
    [Symbol.iterator](): ArrayIterator<number>;
    entries(): ArrayIterator<[number, number]>;
    keys(): ArrayIterator<number>;
    values(): ArrayIterator<number>;
}
export interface Float64Array<TArrayBuffer extends ArrayBufferLike> {
    readonly [Symbol.toStringTag]: "Float64Array";
}
export interface Float64Array<TArrayBuffer extends ArrayBufferLike> {
    includes(searchElement: number, fromIndex?: number): boolean;
}
export interface Float64Array<TArrayBuffer extends ArrayBufferLike> {
    at(index: number): number | undefined;
}
export interface Float64ArrayConstructor {
    readonly prototype: Float64Array<ArrayBufferLike>;
    new (length: number): Float64Array<ArrayBuffer>;
    new (array: ArrayLike<number>): Float64Array<ArrayBuffer>;
    new <TArrayBuffer extends ArrayBufferLike = ArrayBuffer>(buffer: TArrayBuffer, byteOffset?: number, length?: number): Float64Array<TArrayBuffer>;
    new (buffer: ArrayBuffer, byteOffset?: number, length?: number): Float64Array<ArrayBuffer>;
    new (array: ArrayLike<number> | ArrayBuffer): Float64Array<ArrayBuffer>;
    readonly BYTES_PER_ELEMENT: number;
    of(...items: number[]): Float64Array<ArrayBuffer>;
    from(arrayLike: ArrayLike<number>): Float64Array<ArrayBuffer>;
    from<T>(arrayLike: ArrayLike<T>, mapfn: (v: T, k: number) => number, thisArg?: any): Float64Array<ArrayBuffer>;
}
export interface Float64ArrayConstructor {
    new (elements: Iterable<number>): Float64Array<ArrayBuffer>;
    from(elements: Iterable<number>): Float64Array<ArrayBuffer>;
    from<T>(elements: Iterable<T>, mapfn?: (v: T, k: number) => number, thisArg?: any): Float64Array<ArrayBuffer>;
}
export interface Function {
    apply(this: Function, thisArg: any, argArray?: any): any;
    call(this: Function, thisArg: any, ...argArray: any[]): any;
    bind(this: Function, thisArg: any, ...argArray: any[]): any;
    toString(): string;
    prototype: any;
    readonly length: number;
    arguments: any;
    caller: Function;
}
export interface Function {
    readonly name: string;
}
export interface Function {
    [Symbol.hasInstance](value: any): boolean;
}
export interface IArguments {
    [index: number]: any;
    length: number;
    callee: Function;
}
export interface IArguments {
    [Symbol.iterator](): ArrayIterator<any>;
}
export var Infinity: number;
export interface Iterable<T, TReturn = any, TNext = any> {
    [Symbol.iterator](): Iterator<T, TReturn, TNext>;
}
export interface Iterator<T, TReturn = any, TNext = any> {
    next(...[value]: [] | [TNext]): IteratorResult<T, TReturn>;
    return?(value?: TReturn): IteratorResult<T, TReturn>;
    throw?(e?: any): IteratorResult<T, TReturn>;
}
export interface IteratorObject<T, TReturn = unknown, TNext = unknown> extends Iterator<T, TReturn, TNext> {
    [Symbol.iterator](): IteratorObject<T, TReturn, TNext>;
}
export type IteratorResult<T, TReturn = any> = IteratorYieldResult<T> | IteratorReturnResult<TReturn>;
export interface IteratorReturnResult<TReturn> {
    done: true;
    value: TReturn;
}
export interface IteratorYieldResult<TYield> {
    done?: false;
    value: TYield;
}
export interface JSON {
    parse(text: string, reviver?: (this: any, key: string, value: any) => any): any;
    stringify(value: any, replacer?: (this: any, key: string, value: any) => any, space?: string | number): string;
    stringify(value: any, replacer?: (number | string)[] | null, space?: string | number): string;
}
export var JSON: JSON;
export interface JSON {
    readonly [Symbol.toStringTag]: string;
}
export interface Map<K, V> {
    clear(): void;
    delete(key: K): boolean;
    forEach(callbackfn: (value: V, key: K, map: Map<K, V>) => void, thisArg?: any): void;
    get(key: K): V | undefined;
    has(key: K): boolean;
    set(key: K, value: V): this;
    readonly size: number;
}
export var Map: MapConstructor;
export interface Map<K, V> {
    [Symbol.iterator](): MapIterator<[K, V]>;
    entries(): MapIterator<[K, V]>;
    keys(): MapIterator<K>;
    values(): MapIterator<V>;
}
export interface Map<K, V> {
    readonly [Symbol.toStringTag]: string;
}
export interface MapConstructor {
    new (): Map<any, any>;
    new <K, V>(entries?: readonly (readonly [K, V])[] | null): Map<K, V>;
    readonly prototype: Map<any, any>;
}
export interface MapConstructor {
    new (): Map<any, any>;
    new <K, V>(iterable?: Iterable<readonly [K, V]> | null): Map<K, V>;
}
export interface MapConstructor {
    readonly [Symbol.species]: MapConstructor;
}
export interface MapIterator<T> extends IteratorObject<T, BuiltinIteratorReturn, unknown> {
    [Symbol.iterator](): MapIterator<T>;
}
export interface Math {
    readonly E: number;
    readonly LN10: number;
    readonly LN2: number;
    readonly LOG2E: number;
    readonly LOG10E: number;
    readonly PI: number;
    readonly SQRT1_2: number;
    readonly SQRT2: number;
    abs(x: number): number;
    acos(x: number): number;
    asin(x: number): number;
    atan(x: number): number;
    atan2(y: number, x: number): number;
    ceil(x: number): number;
    cos(x: number): number;
    exp(x: number): number;
    floor(x: number): number;
    log(x: number): number;
    max(...values: number[]): number;
    min(...values: number[]): number;
    pow(x: number, y: number): number;
    round(x: number): number;
    sin(x: number): number;
    sqrt(x: number): number;
    tan(x: number): number;
}
export var Math: Math;
export interface Math {
    clz32(x: number): number;
    imul(x: number, y: number): number;
    sign(x: number): number;
    log10(x: number): number;
    log2(x: number): number;
    log1p(x: number): number;
    expm1(x: number): number;
    cosh(x: number): number;
    sinh(x: number): number;
    tanh(x: number): number;
    acosh(x: number): number;
    asinh(x: number): number;
    atanh(x: number): number;
    hypot(...values: number[]): number;
    trunc(x: number): number;
    fround(x: number): number;
    cbrt(x: number): number;
}
export interface Math {
    readonly [Symbol.toStringTag]: string;
}
export var NaN: number;
export interface NewableFunction extends Function {
    apply<T>(this: new () => T, thisArg: T): void;
    apply<T, A extends any[]>(this: new (...args: A) => T, thisArg: T, args: A): void;
    call<T, A extends any[]>(this: new (...args: A) => T, thisArg: T, ...args: A): void;
    bind<T>(this: T, thisArg: any): T;
    bind<A extends any[], B extends any[], R>(this: new (...args: [...A, ...B]) => R, thisArg: any, ...args: A): new (...args: B) => R;
}
export type NonNullable<T> = T & {};
export interface Number {
    toString(radix?: number): string;
    toFixed(fractionDigits?: number): string;
    toExponential(fractionDigits?: number): string;
    toPrecision(precision?: number): string;
    valueOf(): number;
}
export var Number: NumberConstructor;
export interface Number {
}
export interface NumberConstructor {
    new (value?: any): Number;
    (value?: any): number;
    readonly prototype: Number;
    readonly MAX_VALUE: number;
    readonly MIN_VALUE: number;
    readonly NaN: number;
    readonly NEGATIVE_INFINITY: number;
    readonly POSITIVE_INFINITY: number;
}
export interface NumberConstructor {
    readonly EPSILON: number;
    isFinite(number: unknown): boolean;
    isInteger(number: unknown): boolean;
    isNaN(number: unknown): boolean;
    isSafeInteger(number: unknown): boolean;
    readonly MAX_SAFE_INTEGER: number;
    readonly MIN_SAFE_INTEGER: number;
    parseFloat(string: string): number;
    parseInt(string: string, radix?: number): number;
}
export interface Object {
    constructor: Function;
    toString(): string;
    toLocaleString(): string;
    valueOf(): Object;
    hasOwnProperty(v: PropertyKey): boolean;
    isPrototypeOf(v: Object): boolean;
    propertyIsEnumerable(v: PropertyKey): boolean;
}
export var Object: ObjectConstructor;
export interface ObjectConstructor {
    new (value?: any): Object;
    (): any;
    (value: any): any;
    readonly prototype: Object;
    getPrototypeOf(o: any): any;
    getOwnPropertyDescriptor(o: any, p: PropertyKey): PropertyDescriptor | undefined;
    getOwnPropertyNames(o: any): string[];
    create(o: object | null): any;
    create(o: object | null, properties: PropertyDescriptorMap & ThisType<any>): any;
    defineProperty<T>(o: T, p: PropertyKey, attributes: PropertyDescriptor & ThisType<any>): T;
    defineProperties<T>(o: T, properties: PropertyDescriptorMap & ThisType<any>): T;
    seal<T>(o: T): T;
    freeze<T extends Function>(f: T): T;
    freeze<T extends { [idx: string]: U | null | undefined | object; }, U extends string | bigint | number | boolean | symbol>(o: T): Readonly<T>;
    freeze<T>(o: T): Readonly<T>;
    preventExtensions<T>(o: T): T;
    isSealed(o: any): boolean;
    isFrozen(o: any): boolean;
    isExtensible(o: any): boolean;
    keys(o: object): string[];
}
export interface ObjectConstructor {
    assign<T extends {}, U>(target: T, source: U): T & U;
    assign<T extends {}, U, V>(target: T, source1: U, source2: V): T & U & V;
    assign<T extends {}, U, V, W>(target: T, source1: U, source2: V, source3: W): T & U & V & W;
    assign(target: object, ...sources: any[]): any;
    getOwnPropertySymbols(o: any): symbol[];
    keys(o: {}): string[];
    is(value1: any, value2: any): boolean;
    setPrototypeOf(o: any, proto: object | null): any;
}
export interface ObjectConstructor {
    values<T>(o: { [s: string]: T; } | ArrayLike<T>): T[];
    values(o: {}): any[];
    entries<T>(o: { [s: string]: T; } | ArrayLike<T>): [string, T][];
    entries(o: {}): [string, any][];
    getOwnPropertyDescriptors<T>(o: T): { [P in keyof T]: TypedPropertyDescriptor<T[P]>; } & { [x: string]: PropertyDescriptor; };
}
export interface ObjectConstructor {
    fromEntries<T = any>(entries: Iterable<readonly [PropertyKey, T]>): { [k: string]: T; };
    fromEntries(entries: Iterable<readonly any[]>): any;
}
export interface ObjectConstructor {
    hasOwn(o: object, v: PropertyKey): boolean;
}
export type Omit<T, K extends keyof any> = Pick<T, Exclude<keyof T, K>>;
export type OmitThisParameter<T> = unknown extends ThisParameterType<T> ? T : T extends (...args: infer A) => infer R ? (...args: A) => R : T;
export type Parameters<T extends (...args: any) => any> = T extends (...args: infer P) => any ? P : never;
export type Partial<T> = {
    [P in keyof T]?: T[P];
};
export type Pick<T, K extends keyof T> = {
    [P in K]: T[P];
};
export interface Promise<T> {
    then<TResult1 = T, TResult2 = never>(onfulfilled?: ((value: T) => TResult1 | PromiseLike<TResult1>) | undefined | null, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | undefined | null): Promise<TResult1 | TResult2>;
    catch<TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | undefined | null): Promise<T | TResult>;
}
export interface Promise<T> {}
export var Promise: PromiseConstructor;
export interface Promise<T> {
    readonly [Symbol.toStringTag]: string;
}
export interface PromiseConstructor {
    all<T>(values: Iterable<T | PromiseLike<T>>): Promise<Awaited<T>[]>;
    race<T>(values: Iterable<T | PromiseLike<T>>): Promise<Awaited<T>>;
}
export interface PromiseConstructor {
    readonly prototype: Promise<any>;
    new <T>(executor: (resolve: (value: T | PromiseLike<T>) => void, reject: (reason?: any) => void) => void): Promise<T>;
    all<T extends readonly unknown[] | []>(values: T): Promise<{ -readonly [P in keyof T]: Awaited<T[P]>; }>;
    race<T extends readonly unknown[] | []>(values: T): Promise<Awaited<T[number]>>;
    reject<T = never>(reason?: any): Promise<T>;
    resolve(): Promise<void>;
    resolve<T>(value: T): Promise<Awaited<T>>;
    resolve<T>(value: T | PromiseLike<T>): Promise<Awaited<T>>;
}
export interface PromiseConstructor {
    readonly [Symbol.species]: PromiseConstructor;
}
export interface PromiseLike<T> {
    then<TResult1 = T, TResult2 = never>(onfulfilled?: ((value: T) => TResult1 | PromiseLike<TResult1>) | undefined | null, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | undefined | null): PromiseLike<TResult1 | TResult2>;
}
export interface PropertyDescriptor {
    configurable?: boolean;
    enumerable?: boolean;
    value?: any;
    writable?: boolean;
    get?(): any;
    set?(v: any): void;
}
export interface PropertyDescriptorMap {
    [key: PropertyKey]: PropertyDescriptor;
}
export type PropertyKey = string | number | symbol;
export interface RangeError extends Error {
}
export var RangeError: RangeErrorConstructor;
export interface RangeErrorConstructor extends ErrorConstructor {
    new (message?: string): RangeError;
    (message?: string): RangeError;
    readonly prototype: RangeError;
}
export interface RangeErrorConstructor {
    new (message?: string, options?: ErrorOptions): RangeError;
    (message?: string, options?: ErrorOptions): RangeError;
}
export type Readonly<T> = {
    readonly [P in keyof T]: T[P];
};
export interface ReadonlyArray<T> {
    readonly length: number;
    toString(): string;
    toLocaleString(): string;
    concat(...items: ConcatArray<T>[]): T[];
    concat(...items: (T | ConcatArray<T>)[]): T[];
    join(separator?: string): string;
    slice(start?: number, end?: number): T[];
    indexOf(searchElement: T, fromIndex?: number): number;
    lastIndexOf(searchElement: T, fromIndex?: number): number;
    every<S extends T>(predicate: (value: T, index: number, array: readonly T[]) => value is S, thisArg?: any): this is readonly S[];
    every(predicate: (value: T, index: number, array: readonly T[]) => unknown, thisArg?: any): boolean;
    some(predicate: (value: T, index: number, array: readonly T[]) => unknown, thisArg?: any): boolean;
    forEach(callbackfn: (value: T, index: number, array: readonly T[]) => void, thisArg?: any): void;
    map<U>(callbackfn: (value: T, index: number, array: readonly T[]) => U, thisArg?: any): U[];
    filter<S extends T>(predicate: (value: T, index: number, array: readonly T[]) => value is S, thisArg?: any): S[];
    filter(predicate: (value: T, index: number, array: readonly T[]) => unknown, thisArg?: any): T[];
    reduce(callbackfn: (previousValue: T, currentValue: T, currentIndex: number, array: readonly T[]) => T): T;
    reduce(callbackfn: (previousValue: T, currentValue: T, currentIndex: number, array: readonly T[]) => T, initialValue: T): T;
    reduce<U>(callbackfn: (previousValue: U, currentValue: T, currentIndex: number, array: readonly T[]) => U, initialValue: U): U;
    reduceRight(callbackfn: (previousValue: T, currentValue: T, currentIndex: number, array: readonly T[]) => T): T;
    reduceRight(callbackfn: (previousValue: T, currentValue: T, currentIndex: number, array: readonly T[]) => T, initialValue: T): T;
    reduceRight<U>(callbackfn: (previousValue: U, currentValue: T, currentIndex: number, array: readonly T[]) => U, initialValue: U): U;
    readonly [n: number]: T;
}
export interface ReadonlyArray<T> {
    find<S extends T>(predicate: (value: T, index: number, obj: readonly T[]) => value is S, thisArg?: any): S | undefined;
    find(predicate: (value: T, index: number, obj: readonly T[]) => unknown, thisArg?: any): T | undefined;
    findIndex(predicate: (value: T, index: number, obj: readonly T[]) => unknown, thisArg?: any): number;
}
export interface ReadonlyArray<T> {
    [Symbol.iterator](): ArrayIterator<T>;
    entries(): ArrayIterator<[number, T]>;
    keys(): ArrayIterator<number>;
    values(): ArrayIterator<T>;
}
export interface ReadonlyArray<T> {
    readonly [Symbol.unscopables]: {
        [K in keyof readonly any[]]?: boolean;
    };
}
export interface ReadonlyArray<T> {
    includes(searchElement: T, fromIndex?: number): boolean;
}
export interface ReadonlyArray<T> {
    flatMap<U, This = undefined>(
        callback: (this: This, value: T, index: number, array: T[]) => U | ReadonlyArray<U>,
        thisArg?: This,
    ): U[];
    flat<A, D extends number = 1>(
        this: A,
        depth?: D,
    ): FlatArray<A, D>[];
}
export interface ReadonlyArray<T> {
    at(index: number): T | undefined;
}
export type Record<K extends keyof any, T> = {
    [P in K]: T;
};
export interface ReferenceError extends Error {
}
export var ReferenceError: ReferenceErrorConstructor;
export interface ReferenceErrorConstructor extends ErrorConstructor {
    new (message?: string): ReferenceError;
    (message?: string): ReferenceError;
    readonly prototype: ReferenceError;
}
export interface ReferenceErrorConstructor {
    new (message?: string, options?: ErrorOptions): ReferenceError;
    (message?: string, options?: ErrorOptions): ReferenceError;
}
export interface RegExp {
    exec(string: string): RegExpExecArray | null;
    test(string: string): boolean;
    readonly source: string;
    readonly global: boolean;
    readonly ignoreCase: boolean;
    readonly multiline: boolean;
    lastIndex: number;
    compile(pattern: string, flags?: string): this;
}
export var RegExp: RegExpConstructor;
export interface RegExp {
    readonly flags: string;
    readonly sticky: boolean;
    readonly unicode: boolean;
}
export interface RegExp {
    [Symbol.match](string: string): RegExpMatchArray | null;
    [Symbol.replace](string: string, replaceValue: string): string;
    [Symbol.replace](string: string, replacer: (substring: string, ...args: any[]) => string): string;
    [Symbol.search](string: string): number;
    [Symbol.split](string: string, limit?: number): string[];
}
export interface RegExp {
    readonly dotAll: boolean;
}
export interface RegExp {
    [Symbol.matchAll](str: string): RegExpStringIterator<RegExpExecArray>;
}
export interface RegExp {
    readonly hasIndices: boolean;
}
export interface RegExpConstructor {
    new (pattern: RegExp | string): RegExp;
    new (pattern: string, flags?: string): RegExp;
    (pattern: RegExp | string): RegExp;
    (pattern: string, flags?: string): RegExp;
    readonly "prototype": RegExp;
    "$1": string;
    "$2": string;
    "$3": string;
    "$4": string;
    "$5": string;
    "$6": string;
    "$7": string;
    "$8": string;
    "$9": string;
    "input": string;
    "$_": string;
    "lastMatch": string;
    "$&": string;
    "lastParen": string;
    "$+": string;
    "leftContext": string;
    "$`": string;
    "rightContext": string;
    "$'": string;
}
export interface RegExpConstructor {
    new (pattern: RegExp | string, flags?: string): RegExp;
    (pattern: RegExp | string, flags?: string): RegExp;
}
export interface RegExpConstructor {
    readonly [Symbol.species]: RegExpConstructor;
}
export interface RegExpExecArray extends Array<string> {
    index: number;
    input: string;
    0: string;
}
export interface RegExpExecArray {
    groups?: {
        [key: string]: string;
    };
}
export interface RegExpExecArray {
    indices?: RegExpIndicesArray;
}
export interface RegExpIndicesArray extends Array<[number, number] | undefined> {
    groups?: {
        [key: string]: [number, number];
    };
}
export interface RegExpMatchArray extends Array<string> {
    index?: number;
    input?: string;
    0: string;
}
export interface RegExpMatchArray {
    groups?: {
        [key: string]: string;
    };
}
export interface RegExpMatchArray {
    indices?: RegExpIndicesArray;
}
export interface RegExpStringIterator<T> extends IteratorObject<T, BuiltinIteratorReturn, unknown> {
    [Symbol.iterator](): RegExpStringIterator<T>;
}
export type Required<T> = {
    [P in keyof T]-?: T[P];
};
export type ReturnType<T extends (...args: any) => any> = T extends (...args: any) => infer R ? R : any;
export interface Set<T> {
    add(value: T): this;
    clear(): void;
    delete(value: T): boolean;
    forEach(callbackfn: (value: T, value2: T, set: Set<T>) => void, thisArg?: any): void;
    has(value: T): boolean;
    readonly size: number;
}
export var Set: SetConstructor;
export interface Set<T> {
    [Symbol.iterator](): SetIterator<T>;
    entries(): SetIterator<[T, T]>;
    keys(): SetIterator<T>;
    values(): SetIterator<T>;
}
export interface Set<T> {
    readonly [Symbol.toStringTag]: string;
}
export interface SetConstructor {
    new <T = any>(values?: readonly T[] | null): Set<T>;
    readonly prototype: Set<any>;
}
export interface SetConstructor {
    new <T>(iterable?: Iterable<T> | null): Set<T>;
}
export interface SetConstructor {
    readonly [Symbol.species]: SetConstructor;
}
export interface SetIterator<T> extends IteratorObject<T, BuiltinIteratorReturn, unknown> {
    [Symbol.iterator](): SetIterator<T>;
}
export interface String {
    toString(): string;
    charAt(pos: number): string;
    charCodeAt(index: number): number;
    concat(...strings: string[]): string;
    indexOf(searchString: string, position?: number): number;
    lastIndexOf(searchString: string, position?: number): number;
    localeCompare(that: string): number;
    match(regexp: string | RegExp): RegExpMatchArray | null;
    replace(searchValue: string | RegExp, replaceValue: string): string;
    replace(searchValue: string | RegExp, replacer: (substring: string, ...args: any[]) => string): string;
    search(regexp: string | RegExp): number;
    slice(start?: number, end?: number): string;
    split(separator: string | RegExp, limit?: number): string[];
    substring(start: number, end?: number): string;
    toLowerCase(): string;
    toLocaleLowerCase(locales?: string | string[]): string;
    toUpperCase(): string;
    toLocaleUpperCase(locales?: string | string[]): string;
    trim(): string;
    readonly length: number;
    substr(from: number, length?: number): string;
    valueOf(): string;
    readonly [index: number]: string;
}
export var String: StringConstructor;
export interface String {
}
export interface String {
    codePointAt(pos: number): number | undefined;
    includes(searchString: string, position?: number): boolean;
    endsWith(searchString: string, endPosition?: number): boolean;
    normalize(form: "NFC" | "NFD" | "NFKC" | "NFKD"): string;
    normalize(form?: string): string;
    repeat(count: number): string;
    startsWith(searchString: string, position?: number): boolean;
    anchor(name: string): string;
    big(): string;
    blink(): string;
    bold(): string;
    fixed(): string;
    fontcolor(color: string): string;
    fontsize(size: number): string;
    fontsize(size: string): string;
    italics(): string;
    link(url: string): string;
    small(): string;
    strike(): string;
    sub(): string;
    sup(): string;
}
export interface String {
    [Symbol.iterator](): StringIterator<string>;
}
export interface String {
    match(matcher: { [Symbol.match](string: string): RegExpMatchArray | null; }): RegExpMatchArray | null;
    replace(searchValue: { [Symbol.replace](string: string, replaceValue: string): string; }, replaceValue: string): string;
    replace(searchValue: { [Symbol.replace](string: string, replacer: (substring: string, ...args: any[]) => string): string; }, replacer: (substring: string, ...args: any[]) => string): string;
    search(searcher: { [Symbol.search](string: string): number; }): number;
    split(splitter: { [Symbol.split](string: string, limit?: number): string[]; }, limit?: number): string[];
}
export interface String {
    padStart(targetLength: number, padString?: string): string;
    padEnd(targetLength: number, padString?: string): string;
}
export interface String {
    trimEnd(): string;
    trimStart(): string;
    trimLeft(): string;
    trimRight(): string;
}
export interface String {
    matchAll(regexp: RegExp): RegExpStringIterator<RegExpExecArray>;
}
export interface String {
    replaceAll(searchValue: string | RegExp, replaceValue: string): string;
    replaceAll(searchValue: string | RegExp, replacer: (substring: string, ...args: any[]) => string): string;
}
export interface String {
    at(index: number): string | undefined;
}
export interface StringConstructor {
    new (value?: any): String;
    (value?: any): string;
    readonly prototype: String;
    fromCharCode(...codes: number[]): string;
}
export interface StringConstructor {
    fromCodePoint(...codePoints: number[]): string;
    raw(template: { raw: readonly string[] | ArrayLike<string>; }, ...substitutions: any[]): string;
}
export interface StringIterator<T> extends IteratorObject<T, BuiltinIteratorReturn, unknown> {
    [Symbol.iterator](): StringIterator<T>;
}
export interface Symbol {
    toString(): string;
    valueOf(): symbol;
}
export var Symbol: SymbolConstructor;
export interface Symbol {
    [Symbol.toPrimitive](hint: string): symbol;
    readonly [Symbol.toStringTag]: string;
}
export interface Symbol {
    readonly description: string | undefined;
}
export interface SymbolConstructor {
    readonly iterator: unique symbol;
}
export interface SymbolConstructor {
    readonly prototype: Symbol;
    (description?: string | number): symbol;
    for(key: string): symbol;
    keyFor(sym: symbol): string | undefined;
}
export interface SymbolConstructor {
    readonly hasInstance: unique symbol;
    readonly isConcatSpreadable: unique symbol;
    readonly match: unique symbol;
    readonly replace: unique symbol;
    readonly search: unique symbol;
    readonly species: unique symbol;
    readonly split: unique symbol;
    readonly toPrimitive: unique symbol;
    readonly toStringTag: unique symbol;
    readonly unscopables: unique symbol;
}
export interface SymbolConstructor {
    readonly matchAll: unique symbol;
}
export interface SyntaxError extends Error {
}
export var SyntaxError: SyntaxErrorConstructor;
export interface SyntaxErrorConstructor extends ErrorConstructor {
    new (message?: string): SyntaxError;
    (message?: string): SyntaxError;
    readonly prototype: SyntaxError;
}
export interface SyntaxErrorConstructor {
    new (message?: string, options?: ErrorOptions): SyntaxError;
    (message?: string, options?: ErrorOptions): SyntaxError;
}
export interface TemplateStringsArray extends ReadonlyArray<string> {
    readonly raw: readonly string[];
}
export type ThisParameterType<T> = T extends (this: infer U, ...args: never) => any ? U : unknown;
export interface ThisType<T> {}
export interface TypeError extends Error {
}
export var TypeError: TypeErrorConstructor;
export interface TypeErrorConstructor extends ErrorConstructor {
    new (message?: string): TypeError;
    (message?: string): TypeError;
    readonly prototype: TypeError;
}
export interface TypeErrorConstructor {
    new (message?: string, options?: ErrorOptions): TypeError;
    (message?: string, options?: ErrorOptions): TypeError;
}
export interface TypedPropertyDescriptor<T> {
    enumerable?: boolean;
    configurable?: boolean;
    writable?: boolean;
    value?: T;
    get?: () => T;
    set?: (value: T) => void;
}
export type WeakKey = WeakKeyTypes[keyof WeakKeyTypes];
export interface WeakKeyTypes {
    object: object;
}
export interface WeakMap<K extends WeakKey, V> {
    delete(key: K): boolean;
    get(key: K): V | undefined;
    has(key: K): boolean;
    set(key: K, value: V): this;
}
export var WeakMap: WeakMapConstructor;
export interface WeakMap<K extends WeakKey, V> {}
export interface WeakMap<K extends WeakKey, V> {
    readonly [Symbol.toStringTag]: string;
}
export interface WeakMapConstructor {
    new <K extends WeakKey = WeakKey, V = any>(entries?: readonly (readonly [K, V])[] | null): WeakMap<K, V>;
    readonly prototype: WeakMap<WeakKey, any>;
}
export interface WeakMapConstructor {
    new <K extends WeakKey = WeakKey, V = any>(iterable?: Iterable<readonly [K, V]> | null): WeakMap<K, V>;
}
export interface WeakSet<T extends WeakKey> {
    add(value: T): this;
    delete(value: T): boolean;
    has(value: T): boolean;
}
export var WeakSet: WeakSetConstructor;
export interface WeakSet<T extends WeakKey> {}
export interface WeakSet<T extends WeakKey> {
    readonly [Symbol.toStringTag]: string;
}
export interface WeakSetConstructor {
    new <T extends WeakKey = WeakKey>(values?: readonly T[] | null): WeakSet<T>;
    readonly prototype: WeakSet<WeakKey>;
}
export interface WeakSetConstructor {
    new <T extends WeakKey = WeakKey>(iterable: Iterable<T>): WeakSet<T>;
}
export function isFinite(number: number): boolean;
export function isNaN(number: number): boolean;
export function parseFloat(string: string): number;
export function parseInt(string: string, radix?: number): number;
```

## @candlespan/scripts/i18n/de

```ts
export { Language } from '@candlespan/core'
export const de: Language;
```

## @candlespan/scripts/i18n/es

```ts
export { Language } from '@candlespan/core'
export const es: Language;
```

## @candlespan/scripts/i18n/fr

```ts
export { Language } from '@candlespan/core'
export const fr: Language;
```

## @candlespan/scripts/i18n/it

```ts
export { Language } from '@candlespan/core'
export const it: Language;
```

## @candlespan/scripts/i18n/ja

```ts
export { Language } from '@candlespan/core'
export const ja: Language;
```

## @candlespan/scripts/i18n/ko

```ts
export { Language } from '@candlespan/core'
export const ko: Language;
```

## @candlespan/scripts/i18n/pl

```ts
export { Language } from '@candlespan/core'
export type ScriptText = keyof typeof polish.texts;
export const pl: Language;
// Not exported by @candlespan/scripts/i18n/pl, but part of the types above:
const polish: Readonly<{
  locale: "pl";
  texts: Readonly<{ /* all texts */ }>;
}>;
```

## @candlespan/scripts/i18n/pt-BR

```ts
export { Language } from '@candlespan/core'
export const ptBR: Language;
```

## @candlespan/scripts/i18n/ru

```ts
export { Language } from '@candlespan/core'
export const ru: Language;
```

## @candlespan/scripts/i18n/tr

```ts
export { Language } from '@candlespan/core'
export const tr: Language;
```

## @candlespan/scripts/i18n/zh-CN

```ts
export { Language } from '@candlespan/core'
export const zhCN: Language;
```
