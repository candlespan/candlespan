# @candlespan/indicators

## @candlespan/indicators

```ts
export interface About {
  readonly complete: boolean;
  readonly symbol: Readonly<SymbolInfo>;
  readonly interval: Interval;
  readonly barsOf?: ((rules: OtherSymbolRules, symbol: string) => readonly (Bar | null)[]) | undefined;
}
export interface ActiveIndicator {
  id: string;
  key?: string | undefined;
  inputs?: InputValues | undefined;
  hidden?: boolean | undefined;
  name?: string | undefined;
}
export type AnyIndicator = Indicator | LaterIndicator;
export type Available = AnyIndicator | IndicatorSource;
export { ChartModule } from '@candlespan/core'
export type Defined<Id extends string, D extends InputDefinitions> = Indicator<Id, D> & OwnInputs<D>;
export type DefinedLater<Id extends string, D extends InputDefinitions> = LaterIndicator<Id, D> & OwnInputs<D>;
export interface Indicator<Id extends string = string, D extends InputDefinitions = InputDefinitions> extends IndicatorDefinition<Id, D>, Rules<D> {
  warmup(inputs: InputValuesOf<D>, about: About): number;
  calculate(bars: readonly Bar[], inputs: InputValuesOf<D>, about: About): Record<string, PlotValues>;
}
export interface IndicatorDefinition<Id extends string = string, D extends InputDefinitions = InputDefinitions> {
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
export interface IndicatorSource<Id extends string = string> {
  readonly prefix: string;
  readonly state: SourceState<Id>;
  watch(listener: () => void): () => void;
  reload(): void;
  inChart?(chart: Owner): PartsInChart<Id>;
}
export interface IndicatorValues {
  readonly time: number;
  readonly closed: boolean;
  readonly values: Readonly<Record<string, number | string | null>>;
}
export interface IndicatorsApi<out I extends IndicatorDefinition = IndicatorDefinition, A extends Available = Available> extends Surface {
  readonly settings: Omit<Surface, 'open'> & {
    open(item: ShownIndicator<I>, at?: HTMLElement): void;
  };
  readonly active: readonly ShownIndicator<I>[];
  add<Id extends I['id']>(indicator: {
    readonly id: Id;
    readonly inputs?: Partial<InputsOf<WithId<I, Id>>> | undefined;
  }): ShownIndicator<WithId<I, Id>>;
  change<Item extends ShownIndicator<I>>(item: Item, changes: {
    readonly inputs?: Partial<Item['inputs']> | undefined;
    readonly hidden?: boolean | undefined;
  }): void;
  remove(item: ShownIndicator<I>): void;
  valuesOf(item: ShownIndicator<I>): IndicatorValues | null;
  watchValues(item: ShownIndicator<I>, listener: (values: IndicatorValues) => void): () => void;
  update(options: Partial<IndicatorsLiveOptions<A>>): void;
  reset(): void;
  readonly canUndo: 'removed' | 'reset' | 'set' | null;
  undo(): void;
}
export interface IndicatorsLiveOptions<A extends Available = Available> {
  available: readonly A[];
  onChange?: ((active: readonly ShownIndicator<Offered<A>>[]) => void) | undefined;
  controls?: boolean | undefined;
  denied?: { readonly [Id in Offered<A>['id']]?: string | undefined; } | undefined;
  onDenied?: ((id: Offered<A>['id']) => void) | undefined;
  place?: ControlPlace | undefined;
  legend?: boolean | undefined;
}
export interface IndicatorsOptions<A extends Available = Available, S extends IndicatorSets | undefined = IndicatorSets | undefined> extends IndicatorsLiveOptions<A> {
  initial?: readonly StartIndicator<Offered<A>>[] | undefined;
  sets?: S;
}
export type InputDefinition = Extract<Field, {
  type: 'integer' | 'number' | 'color' | 'switch' | 'choice' | 'source';
}>;
export type InputDefinitions = Readonly<Record<string, InputDefinition>>;
export type InputValues = Record<string, InputValue>;
export type InputValuesOf<D extends InputDefinitions> = { readonly [Name in keyof D]: ValueOf<D[Name]>; };
export type LaterAnswer = {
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
export interface LaterIndicator<Id extends string = string, D extends InputDefinitions = InputDefinitions> extends IndicatorDefinition<Id, D>, Rules<D> {
  readonly credit?: ShownText | undefined;
  readonly runs?: 'close' | 'price' | undefined;
  readonly lag?: number | undefined;
  run(request: LaterRequest<D>, signal: AbortSignal): Promise<LaterAnswer>;
}
export interface LaterRequest<D extends InputDefinitions = InputDefinitions> extends About {
  readonly bars: readonly Bar[];
  readonly inputs: WithoutColors<D>;
  readonly known?: number | undefined;
  readonly pressed?: boolean | undefined;
}
export interface PartsInChart<Id extends string = string> {
  add?(id: Id): void;
  inputsOf?(id: Id): readonly InputValues[];
  open?(id?: Id): void;
  canOpen?(id: Id): boolean;
}
export type Plot<Input extends string = string> = ({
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
export interface PlotFill<Input extends string = string> {
  readonly between: readonly [plot: string, other: string];
  readonly color: Input;
  readonly below?: Input | undefined;
  readonly opacity?: Input | undefined;
}
export type PlotValues = PlotList | {
  readonly values: PlotList;
  readonly colors: readonly (string | null)[];
};
export type ShownIndicator<I extends IndicatorDefinition = IndicatorDefinition> = I extends IndicatorDefinition ? {
  readonly key: string;
  readonly id: I['id'];
  readonly inputs: InputsOf<I>;
  readonly hidden?: boolean | undefined;
} : never;
export interface ShownText {
  readonly text: string;
  readonly values?: Readonly<Record<string, string | number>> | undefined;
}
export interface SourceState<Id extends string = string> {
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
export type StartIndicator<I extends IndicatorDefinition = IndicatorDefinition> = I extends IndicatorDefinition ? {
  readonly id: I['id'];
  readonly key?: string | undefined;
  readonly inputs?: Partial<InputsOf<I>> | undefined;
  readonly name?: string | undefined;
} : never;
export const accumulationDistribution: Defined<"accumulation-distribution", {
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>;
export const adx: Defined<"adx", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly smoothing: {
    readonly type: 'integer';
    readonly label: "ADX smoothing";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly adxColor: {
    readonly type: 'color';
    readonly label: "ADX color";
    readonly default: string;
  };
  readonly plusColor: {
    readonly type: 'color';
    readonly label: "+DI color";
    readonly default: string;
  };
  readonly minusColor: {
    readonly type: 'color';
    readonly label: "-DI color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>;
export const alligator: Defined<"alligator", {
  readonly jaw: {
    readonly type: 'integer';
    readonly label: "Jaw length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly jawShift: {
    readonly type: 'integer';
    readonly label: "Jaw shift";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly teeth: {
    readonly type: 'integer';
    readonly label: "Teeth length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly teethShift: {
    readonly type: 'integer';
    readonly label: "Teeth shift";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly lips: {
    readonly type: 'integer';
    readonly label: "Lips length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly lipsShift: {
    readonly type: 'integer';
    readonly label: "Lips shift";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly jawColor: {
    readonly type: 'color';
    readonly label: "Jaw color";
    readonly default: string;
  };
  readonly teethColor: {
    readonly type: 'color';
    readonly label: "Teeth color";
    readonly default: string;
  };
  readonly lipsColor: {
    readonly type: 'color';
    readonly label: "Lips color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>;
export const alma: Defined<"alma", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly offset: {
    readonly type: "number";
    readonly label: "Offset";
    readonly default: 0.85;
    readonly min: 0;
    readonly max: 1;
  };
  readonly sigma: {
    readonly type: "number";
    readonly label: "Sigma";
    readonly default: 6;
    readonly min: 0.1;
    readonly max: 100;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>;
export const aroon: Defined<"aroon", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly upColor: {
    readonly type: 'color';
    readonly label: "Up color";
    readonly default: string;
  };
  readonly downColor: {
    readonly type: 'color';
    readonly label: "Down color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>;
export const aroonOscillator: Defined<"aroon-oscillator", {
  readonly length: ReturnType<typeof lengthOf<'Length'>>;
  readonly color: ReturnType<typeof colorOf<'Color'>>;
  readonly width: ReturnType<typeof widthOf<'Line width'>>;
}>;
export const atr: Defined<"atr", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>;
export const averagePrice: Defined<"average-price", {
  readonly source: {
    readonly type: "source";
    readonly label: "Price";
    readonly default: "median";
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>;
export const awesomeOscillator: Defined<"awesome-oscillator", {
  readonly fast: {
    readonly type: 'integer';
    readonly label: "Fast length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly slow: {
    readonly type: 'integer';
    readonly label: "Slow length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly upColor: {
    readonly type: 'color';
    readonly label: "Up color";
    readonly default: string;
  };
  readonly downColor: {
    readonly type: 'color';
    readonly label: "Down color";
    readonly default: string;
  };
}>;
export const balanceOfPower: Defined<"balance-of-power", {
  readonly length: ReturnType<typeof lengthOf<'Length'>>;
  readonly color: ReturnType<typeof colorOf<'Color'>>;
  readonly width: ReturnType<typeof widthOf<'Line width'>>;
}>;
export const bandwidth: Defined<"bandwidth", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly deviations: {
    readonly type: 'number';
    readonly label: 'Standard deviations';
    readonly default: 2;
    readonly min: 0.1;
    readonly max: 20;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>;
export const bearPower: Defined<"bear-power", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
}>;
export const bollingerBands: Defined<"bollinger-bands", {
  readonly middleColor: {
    readonly type: 'color';
    readonly label: "Middle color";
    readonly default: string;
  };
  readonly bandColor: {
    readonly type: 'color';
    readonly label: "Band color";
    readonly default: string;
  };
  readonly fillColor: {
    readonly type: 'color';
    readonly label: "Fill color";
    readonly default: string;
  };
  readonly opacity: {
    readonly type: 'integer';
    readonly label: "Fill opacity, %";
    readonly default: number;
    readonly min: 0;
    readonly max: 100;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly deviations: {
    readonly type: "number";
    readonly label: "Standard deviations";
    readonly default: 2;
    readonly min: 0.1;
    readonly max: 20;
  };
}>;
export const builtIn: readonly [Defined<"sma", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>, Defined<"ema", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>, Defined<"wma", {
  readonly length: ReturnType<typeof lengthOf<'Length'>>;
  readonly color: ReturnType<typeof colorOf<'Color'>>;
  readonly width: ReturnType<typeof widthOf<'Line width'>>;
}>, Defined<"hma", {
  readonly length: ReturnType<typeof lengthOf<'Length'>>;
  readonly color: ReturnType<typeof colorOf<'Color'>>;
  readonly width: ReturnType<typeof widthOf<'Line width'>>;
}>, Defined<"vwma", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>, Defined<"smma", {
  readonly length: ReturnType<typeof lengthOf<'Length'>>;
  readonly color: ReturnType<typeof colorOf<'Color'>>;
  readonly width: ReturnType<typeof widthOf<'Line width'>>;
}>, Defined<"kama", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly fast: {
    readonly type: 'integer';
    readonly label: "Fast length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly slow: {
    readonly type: 'integer';
    readonly label: "Slow length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>, Defined<"dema", {
  readonly length: ReturnType<typeof lengthOf<'Length'>>;
  readonly color: ReturnType<typeof colorOf<'Color'>>;
  readonly width: ReturnType<typeof widthOf<'Line width'>>;
}>, Defined<"tema", {
  readonly length: ReturnType<typeof lengthOf<'Length'>>;
  readonly color: ReturnType<typeof colorOf<'Color'>>;
  readonly width: ReturnType<typeof widthOf<'Line width'>>;
}>, Defined<"lsma", {
  readonly length: ReturnType<typeof lengthOf<'Length'>>;
  readonly color: ReturnType<typeof colorOf<'Color'>>;
  readonly width: ReturnType<typeof widthOf<'Line width'>>;
}>, Defined<"alma", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly offset: {
    readonly type: "number";
    readonly label: "Offset";
    readonly default: 0.85;
    readonly min: 0;
    readonly max: 1;
  };
  readonly sigma: {
    readonly type: "number";
    readonly label: "Sigma";
    readonly default: 6;
    readonly min: 0.1;
    readonly max: 100;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>, Defined<"average-price", {
  readonly source: {
    readonly type: "source";
    readonly label: "Price";
    readonly default: "median";
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>, Defined<"ichimoku", {
  readonly conversion: {
    readonly type: 'integer';
    readonly label: "Conversion length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly base: {
    readonly type: 'integer';
    readonly label: "Base length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly span: {
    readonly type: 'integer';
    readonly label: "Leading span B length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly shift: {
    readonly type: 'integer';
    readonly label: "Shift";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly conversionColor: {
    readonly type: 'color';
    readonly label: "Conversion color";
    readonly default: string;
  };
  readonly baseColor: {
    readonly type: 'color';
    readonly label: "Base color";
    readonly default: string;
  };
  readonly laggingColor: {
    readonly type: 'color';
    readonly label: "Lagging span color";
    readonly default: string;
  };
  readonly upColor: {
    readonly type: 'color';
    readonly label: "Leading span A color";
    readonly default: string;
  };
  readonly downColor: {
    readonly type: 'color';
    readonly label: "Leading span B color";
    readonly default: string;
  };
  readonly opacity: {
    readonly type: 'integer';
    readonly label: "Fill opacity, %";
    readonly default: number;
    readonly min: 0;
    readonly max: 100;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>, Defined<"adx", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly smoothing: {
    readonly type: 'integer';
    readonly label: "ADX smoothing";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly adxColor: {
    readonly type: 'color';
    readonly label: "ADX color";
    readonly default: string;
  };
  readonly plusColor: {
    readonly type: 'color';
    readonly label: "+DI color";
    readonly default: string;
  };
  readonly minusColor: {
    readonly type: 'color';
    readonly label: "-DI color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>, Defined<"supertrend", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "ATR length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly multiplier: {
    readonly type: "number";
    readonly label: "Multiplier";
    readonly default: 3;
    readonly min: 0.1;
    readonly max: 50;
  };
  readonly upColor: {
    readonly type: 'color';
    readonly label: "Up color";
    readonly default: string;
  };
  readonly downColor: {
    readonly type: 'color';
    readonly label: "Down color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>, Defined<"parabolic-sar", {
  readonly step: {
    readonly type: "number";
    readonly label: "Step";
    readonly default: 0.02;
    readonly min: 0.001;
    readonly max: 1;
  };
  readonly most: {
    readonly type: "number";
    readonly label: "Maximum";
    readonly default: 0.2;
    readonly min: 0.001;
    readonly max: 1;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly size: {
    readonly type: 'number';
    readonly label: "Point size";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>, Defined<"pivot-points", {
  readonly pivotColor: {
    readonly type: 'color';
    readonly label: "Pivot color";
    readonly default: string;
  };
  readonly resistanceColor: {
    readonly type: 'color';
    readonly label: "Resistance color";
    readonly default: string;
  };
  readonly supportColor: {
    readonly type: 'color';
    readonly label: "Support color";
    readonly default: string;
  };
  readonly size: {
    readonly type: 'number';
    readonly label: "Point size";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>, Defined<"zigzag", {
  readonly deviation: {
    readonly type: "number";
    readonly label: "Smallest move, %";
    readonly default: 5;
    readonly min: 0.01;
    readonly max: 90;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly lastColor: {
    readonly type: 'color';
    readonly label: "Color of the last line";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>, Defined<"alligator", {
  readonly jaw: {
    readonly type: 'integer';
    readonly label: "Jaw length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly jawShift: {
    readonly type: 'integer';
    readonly label: "Jaw shift";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly teeth: {
    readonly type: 'integer';
    readonly label: "Teeth length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly teethShift: {
    readonly type: 'integer';
    readonly label: "Teeth shift";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly lips: {
    readonly type: 'integer';
    readonly label: "Lips length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly lipsShift: {
    readonly type: 'integer';
    readonly label: "Lips shift";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly jawColor: {
    readonly type: 'color';
    readonly label: "Jaw color";
    readonly default: string;
  };
  readonly teethColor: {
    readonly type: 'color';
    readonly label: "Teeth color";
    readonly default: string;
  };
  readonly lipsColor: {
    readonly type: 'color';
    readonly label: "Lips color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>, Defined<"aroon", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly upColor: {
    readonly type: 'color';
    readonly label: "Up color";
    readonly default: string;
  };
  readonly downColor: {
    readonly type: 'color';
    readonly label: "Down color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>, Defined<"aroon-oscillator", {
  readonly length: ReturnType<typeof lengthOf<'Length'>>;
  readonly color: ReturnType<typeof colorOf<'Color'>>;
  readonly width: ReturnType<typeof widthOf<'Line width'>>;
}>, Defined<"vortex", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly plusColor: {
    readonly type: 'color';
    readonly label: "+VI color";
    readonly default: string;
  };
  readonly minusColor: {
    readonly type: 'color';
    readonly label: "-VI color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>, Defined<"bull-power", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
}>, Defined<"bear-power", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
}>, Defined<"chandelier-exit", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly multiplier: {
    readonly type: "number";
    readonly label: "Multiplier";
    readonly default: 3;
    readonly min: 0.1;
    readonly max: 50;
  };
  readonly longColor: {
    readonly type: 'color';
    readonly label: "Color for long";
    readonly default: string;
  };
  readonly shortColor: {
    readonly type: 'color';
    readonly label: "Color for short";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>, Defined<"fractals", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "Bars on each side";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly highColor: {
    readonly type: 'color';
    readonly label: "High color";
    readonly default: string;
  };
  readonly lowColor: {
    readonly type: 'color';
    readonly label: "Low color";
    readonly default: string;
  };
}>, Defined<"bollinger-bands", {
  readonly middleColor: {
    readonly type: 'color';
    readonly label: "Middle color";
    readonly default: string;
  };
  readonly bandColor: {
    readonly type: 'color';
    readonly label: "Band color";
    readonly default: string;
  };
  readonly fillColor: {
    readonly type: 'color';
    readonly label: "Fill color";
    readonly default: string;
  };
  readonly opacity: {
    readonly type: 'integer';
    readonly label: "Fill opacity, %";
    readonly default: number;
    readonly min: 0;
    readonly max: 100;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly deviations: {
    readonly type: "number";
    readonly label: "Standard deviations";
    readonly default: 2;
    readonly min: 0.1;
    readonly max: 20;
  };
}>, Defined<"atr", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>, Defined<"keltner-channels", {
  readonly middleColor: {
    readonly type: 'color';
    readonly label: "Middle color";
    readonly default: string;
  };
  readonly bandColor: {
    readonly type: 'color';
    readonly label: "Band color";
    readonly default: string;
  };
  readonly fillColor: {
    readonly type: 'color';
    readonly label: "Fill color";
    readonly default: string;
  };
  readonly opacity: {
    readonly type: 'integer';
    readonly label: "Fill opacity, %";
    readonly default: number;
    readonly min: 0;
    readonly max: 100;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly multiplier: {
    readonly type: "number";
    readonly label: "Multiplier";
    readonly default: 2;
    readonly min: 0.1;
    readonly max: 50;
  };
  readonly atrLength: {
    readonly type: 'integer';
    readonly label: "ATR length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
}>, Defined<"donchian-channels", {
  readonly middleColor: {
    readonly type: 'color';
    readonly label: "Middle color";
    readonly default: string;
  };
  readonly bandColor: {
    readonly type: 'color';
    readonly label: "Band color";
    readonly default: string;
  };
  readonly fillColor: {
    readonly type: 'color';
    readonly label: "Fill color";
    readonly default: string;
  };
  readonly opacity: {
    readonly type: 'integer';
    readonly label: "Fill opacity, %";
    readonly default: number;
    readonly min: 0;
    readonly max: 100;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
}>, Defined<"envelopes", {
  readonly middleColor: {
    readonly type: 'color';
    readonly label: "Middle color";
    readonly default: string;
  };
  readonly bandColor: {
    readonly type: 'color';
    readonly label: "Band color";
    readonly default: string;
  };
  readonly fillColor: {
    readonly type: 'color';
    readonly label: "Fill color";
    readonly default: string;
  };
  readonly opacity: {
    readonly type: 'integer';
    readonly label: "Fill opacity, %";
    readonly default: number;
    readonly min: 0;
    readonly max: 100;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly percent: {
    readonly type: "number";
    readonly label: "Distance, %";
    readonly default: 2.5;
    readonly min: 0.01;
    readonly max: 100;
  };
}>, Defined<"percent-b", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly deviations: {
    readonly type: 'number';
    readonly label: 'Standard deviations';
    readonly default: 2;
    readonly min: 0.1;
    readonly max: 20;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>, Defined<"bandwidth", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly deviations: {
    readonly type: 'number';
    readonly label: 'Standard deviations';
    readonly default: 2;
    readonly min: 0.1;
    readonly max: 20;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>, Defined<"standard-deviation", {
  readonly length: ReturnType<typeof lengthOf<'Length'>>;
  readonly color: ReturnType<typeof colorOf<'Color'>>;
  readonly width: ReturnType<typeof widthOf<'Line width'>>;
}>, Defined<"historical-volatility", {
  readonly length: {
    readonly type: "integer";
    readonly label: "Length";
    readonly default: 20;
    readonly min: 2;
    readonly max: 500;
  };
  readonly days: {
    readonly type: "integer";
    readonly label: "Trading days of a year";
    readonly default: 252;
    readonly min: 1;
    readonly max: 366;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>, Defined<"choppiness", {
  readonly length: {
    readonly type: "integer";
    readonly label: "Length";
    readonly default: 14;
    readonly min: 2;
    readonly max: 500;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>, Defined<"mass-index", {
  readonly smoothing: {
    readonly type: 'integer';
    readonly label: "EMA length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>, Defined<"ulcer-index", {
  readonly length: ReturnType<typeof lengthOf<'Length'>>;
  readonly color: ReturnType<typeof colorOf<'Color'>>;
  readonly width: ReturnType<typeof widthOf<'Line width'>>;
}>, Defined<"rsi", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>, Defined<"macd", {
  readonly fast: {
    readonly type: 'integer';
    readonly label: "Fast length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly slow: {
    readonly type: 'integer';
    readonly label: "Slow length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly signal: {
    readonly type: 'integer';
    readonly label: "Signal length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly macdColor: {
    readonly type: 'color';
    readonly label: "MACD color";
    readonly default: string;
  };
  readonly macdWidth: {
    readonly type: 'number';
    readonly label: "MACD line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
  readonly signalColor: {
    readonly type: 'color';
    readonly label: "Signal color";
    readonly default: string;
  };
  readonly signalWidth: {
    readonly type: 'number';
    readonly label: "Signal line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>, Defined<"stochastic", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly smoothing: {
    readonly type: 'integer';
    readonly label: "%K smoothing";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly signal: {
    readonly type: 'integer';
    readonly label: "%D length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly kColor: {
    readonly type: 'color';
    readonly label: "%K color";
    readonly default: string;
  };
  readonly kWidth: {
    readonly type: 'number';
    readonly label: "%K line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
  readonly dColor: {
    readonly type: 'color';
    readonly label: "%D color";
    readonly default: string;
  };
  readonly dWidth: {
    readonly type: 'number';
    readonly label: "%D line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>, Defined<"cci", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>, Defined<"williams-r", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>, Defined<"stochastic-rsi", {
  readonly rsiLength: {
    readonly type: 'integer';
    readonly label: "RSI length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly length: {
    readonly type: 'integer';
    readonly label: "Stochastic length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly smoothing: {
    readonly type: 'integer';
    readonly label: "%K smoothing";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly signal: {
    readonly type: 'integer';
    readonly label: "%D length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly kColor: {
    readonly type: 'color';
    readonly label: "%K color";
    readonly default: string;
  };
  readonly dColor: {
    readonly type: 'color';
    readonly label: "%D color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>, Defined<"momentum", {
  readonly length: ReturnType<typeof lengthOf<'Length'>>;
  readonly color: ReturnType<typeof colorOf<'Color'>>;
  readonly width: ReturnType<typeof widthOf<'Line width'>>;
}>, Defined<"roc", {
  readonly length: ReturnType<typeof lengthOf<'Length'>>;
  readonly color: ReturnType<typeof colorOf<'Color'>>;
  readonly width: ReturnType<typeof widthOf<'Line width'>>;
}>, Defined<"trix", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly signal: {
    readonly type: 'integer';
    readonly label: "Signal length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly signalColor: {
    readonly type: 'color';
    readonly label: "Signal color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>, Defined<"awesome-oscillator", {
  readonly fast: {
    readonly type: 'integer';
    readonly label: "Fast length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly slow: {
    readonly type: 'integer';
    readonly label: "Slow length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly upColor: {
    readonly type: 'color';
    readonly label: "Up color";
    readonly default: string;
  };
  readonly downColor: {
    readonly type: 'color';
    readonly label: "Down color";
    readonly default: string;
  };
}>, Defined<"ppo", {
  readonly fast: {
    readonly type: 'integer';
    readonly label: "Fast length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly slow: {
    readonly type: 'integer';
    readonly label: "Slow length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly signal: {
    readonly type: 'integer';
    readonly label: "Signal length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly signalColor: {
    readonly type: 'color';
    readonly label: "Signal color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>, Defined<"true-strength-index", {
  readonly long: {
    readonly type: 'integer';
    readonly label: "Long length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly short: {
    readonly type: 'integer';
    readonly label: "Short length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly signal: {
    readonly type: 'integer';
    readonly label: "Signal length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly signalColor: {
    readonly type: 'color';
    readonly label: "Signal color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>, Defined<"ultimate-oscillator", {
  readonly short: {
    readonly type: 'integer';
    readonly label: "Short length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly middle: {
    readonly type: 'integer';
    readonly label: "Middle length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly long: {
    readonly type: 'integer';
    readonly label: "Long length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>, Defined<"detrended-price", {
  readonly length: ReturnType<typeof lengthOf<'Length'>>;
  readonly color: ReturnType<typeof colorOf<'Color'>>;
  readonly width: ReturnType<typeof widthOf<'Line width'>>;
}>, Defined<"chande-momentum", {
  readonly length: ReturnType<typeof lengthOf<'Length'>>;
  readonly color: ReturnType<typeof colorOf<'Color'>>;
  readonly width: ReturnType<typeof widthOf<'Line width'>>;
}>, Defined<"connors-rsi", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "RSI length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly streak: {
    readonly type: 'integer';
    readonly label: "Streak length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly rank: {
    readonly type: 'integer';
    readonly label: "Rank length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>, Defined<"coppock", {
  readonly long: {
    readonly type: 'integer';
    readonly label: "Long ROC length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly short: {
    readonly type: 'integer';
    readonly label: "Short ROC length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly length: {
    readonly type: 'integer';
    readonly label: "WMA length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>, Defined<"kst", {
  readonly rate1: {
    readonly type: 'integer';
    readonly label: "ROC length 1";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly rate2: {
    readonly type: 'integer';
    readonly label: "ROC length 2";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly rate3: {
    readonly type: 'integer';
    readonly label: "ROC length 3";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly rate4: {
    readonly type: 'integer';
    readonly label: "ROC length 4";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly mean1: {
    readonly type: 'integer';
    readonly label: "SMA length 1";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly mean2: {
    readonly type: 'integer';
    readonly label: "SMA length 2";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly mean3: {
    readonly type: 'integer';
    readonly label: "SMA length 3";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly mean4: {
    readonly type: 'integer';
    readonly label: "SMA length 4";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly signal: {
    readonly type: 'integer';
    readonly label: "Signal length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly signalColor: {
    readonly type: 'color';
    readonly label: "Signal color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>, Defined<"fisher-transform", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly triggerColor: {
    readonly type: 'color';
    readonly label: "Trigger color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>, Defined<"balance-of-power", {
  readonly length: ReturnType<typeof lengthOf<'Length'>>;
  readonly color: ReturnType<typeof colorOf<'Color'>>;
  readonly width: ReturnType<typeof widthOf<'Line width'>>;
}>, Defined<"vwap", {
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>, Defined<"obv", {
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>, Defined<"mfi", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>, Defined<"accumulation-distribution", {
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>, Defined<"chaikin-money-flow", {
  readonly length: ReturnType<typeof lengthOf<'Length'>>;
  readonly color: ReturnType<typeof colorOf<'Color'>>;
  readonly width: ReturnType<typeof widthOf<'Line width'>>;
}>, Defined<"chaikin-oscillator", {
  readonly fast: {
    readonly type: 'integer';
    readonly label: "Fast length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly slow: {
    readonly type: 'integer';
    readonly label: "Slow length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>, Defined<"force-index", {
  readonly length: ReturnType<typeof lengthOf<'Length'>>;
  readonly color: ReturnType<typeof colorOf<'Color'>>;
  readonly width: ReturnType<typeof widthOf<'Line width'>>;
}>, Defined<"ease-of-movement", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly divisor: {
    readonly type: "integer";
    readonly label: "Volume divisor";
    readonly default: 10000;
    readonly min: 1;
    readonly max: 1000000000;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>, Defined<"volume-oscillator", {
  readonly fast: {
    readonly type: 'integer';
    readonly label: "Fast length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly slow: {
    readonly type: 'integer';
    readonly label: "Slow length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly signal: {
    readonly type: 'integer';
    readonly label: "Signal length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly signalColor: {
    readonly type: 'color';
    readonly label: "Signal color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>, Defined<"price-volume-trend", {
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>];
export const bullPower: Defined<"bull-power", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
}>;
export const cci: Defined<"cci", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>;
export const chaikinMoneyFlow: Defined<"chaikin-money-flow", {
  readonly length: ReturnType<typeof lengthOf<'Length'>>;
  readonly color: ReturnType<typeof colorOf<'Color'>>;
  readonly width: ReturnType<typeof widthOf<'Line width'>>;
}>;
export const chaikinOscillator: Defined<"chaikin-oscillator", {
  readonly fast: {
    readonly type: 'integer';
    readonly label: "Fast length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly slow: {
    readonly type: 'integer';
    readonly label: "Slow length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>;
export const chandeMomentum: Defined<"chande-momentum", {
  readonly length: ReturnType<typeof lengthOf<'Length'>>;
  readonly color: ReturnType<typeof colorOf<'Color'>>;
  readonly width: ReturnType<typeof widthOf<'Line width'>>;
}>;
export const chandelierExit: Defined<"chandelier-exit", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly multiplier: {
    readonly type: "number";
    readonly label: "Multiplier";
    readonly default: 3;
    readonly min: 0.1;
    readonly max: 50;
  };
  readonly longColor: {
    readonly type: 'color';
    readonly label: "Color for long";
    readonly default: string;
  };
  readonly shortColor: {
    readonly type: 'color';
    readonly label: "Color for short";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>;
export const choppiness: Defined<"choppiness", {
  readonly length: {
    readonly type: "integer";
    readonly label: "Length";
    readonly default: 14;
    readonly min: 2;
    readonly max: 500;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>;
export const connorsRsi: Defined<"connors-rsi", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "RSI length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly streak: {
    readonly type: 'integer';
    readonly label: "Streak length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly rank: {
    readonly type: 'integer';
    readonly label: "Rank length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>;
export const coppock: Defined<"coppock", {
  readonly long: {
    readonly type: 'integer';
    readonly label: "Long ROC length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly short: {
    readonly type: 'integer';
    readonly label: "Short ROC length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly length: {
    readonly type: 'integer';
    readonly label: "WMA length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>;
export function correlation<const Name extends string>(symbols: readonly [Name, ...Name[]]): Defined<"correlation", {
  readonly symbol: {
    readonly type: "choice";
    readonly label: "Symbol";
    readonly options: readonly [Name, ...Name[]];
    readonly default: Name;
  };
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly max: 500;
    readonly min: 2;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>;
export function defineIndicator<const Id extends string, const D extends InputDefinitions>(definition: DefinedLater<Id, D>): DefinedLater<Id, D>;
export function defineIndicator<const Id extends string, const D extends InputDefinitions>(definition: Defined<Id, D>): Defined<Id, D>;
export const dema: Defined<"dema", Inputs>;
export const detrendedPrice: Defined<"detrended-price", {
  readonly length: ReturnType<typeof lengthOf<'Length'>>;
  readonly color: ReturnType<typeof colorOf<'Color'>>;
  readonly width: ReturnType<typeof widthOf<'Line width'>>;
}>;
export const donchianChannels: Defined<"donchian-channels", {
  readonly middleColor: {
    readonly type: 'color';
    readonly label: "Middle color";
    readonly default: string;
  };
  readonly bandColor: {
    readonly type: 'color';
    readonly label: "Band color";
    readonly default: string;
  };
  readonly fillColor: {
    readonly type: 'color';
    readonly label: "Fill color";
    readonly default: string;
  };
  readonly opacity: {
    readonly type: 'integer';
    readonly label: "Fill opacity, %";
    readonly default: number;
    readonly min: 0;
    readonly max: 100;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
}>;
export const easeOfMovement: Defined<"ease-of-movement", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly divisor: {
    readonly type: "integer";
    readonly label: "Volume divisor";
    readonly default: 10000;
    readonly min: 1;
    readonly max: 1000000000;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>;
export const ema: Defined<"ema", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>;
export const envelopes: Defined<"envelopes", {
  readonly middleColor: {
    readonly type: 'color';
    readonly label: "Middle color";
    readonly default: string;
  };
  readonly bandColor: {
    readonly type: 'color';
    readonly label: "Band color";
    readonly default: string;
  };
  readonly fillColor: {
    readonly type: 'color';
    readonly label: "Fill color";
    readonly default: string;
  };
  readonly opacity: {
    readonly type: 'integer';
    readonly label: "Fill opacity, %";
    readonly default: number;
    readonly min: 0;
    readonly max: 100;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly percent: {
    readonly type: "number";
    readonly label: "Distance, %";
    readonly default: 2.5;
    readonly min: 0.01;
    readonly max: 100;
  };
}>;
export const fisherTransform: Defined<"fisher-transform", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly triggerColor: {
    readonly type: 'color';
    readonly label: "Trigger color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>;
export const forceIndex: Defined<"force-index", {
  readonly length: ReturnType<typeof lengthOf<'Length'>>;
  readonly color: ReturnType<typeof colorOf<'Color'>>;
  readonly width: ReturnType<typeof widthOf<'Line width'>>;
}>;
export const fractals: Defined<"fractals", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "Bars on each side";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly highColor: {
    readonly type: 'color';
    readonly label: "High color";
    readonly default: string;
  };
  readonly lowColor: {
    readonly type: 'color';
    readonly label: "Low color";
    readonly default: string;
  };
}>;
export const historicalVolatility: Defined<"historical-volatility", {
  readonly length: {
    readonly type: "integer";
    readonly label: "Length";
    readonly default: 20;
    readonly min: 2;
    readonly max: 500;
  };
  readonly days: {
    readonly type: "integer";
    readonly label: "Trading days of a year";
    readonly default: 252;
    readonly min: 1;
    readonly max: 366;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>;
export const hma: Defined<"hma", Inputs>;
export const ichimoku: Defined<"ichimoku", {
  readonly conversion: {
    readonly type: 'integer';
    readonly label: "Conversion length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly base: {
    readonly type: 'integer';
    readonly label: "Base length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly span: {
    readonly type: 'integer';
    readonly label: "Leading span B length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly shift: {
    readonly type: 'integer';
    readonly label: "Shift";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly conversionColor: {
    readonly type: 'color';
    readonly label: "Conversion color";
    readonly default: string;
  };
  readonly baseColor: {
    readonly type: 'color';
    readonly label: "Base color";
    readonly default: string;
  };
  readonly laggingColor: {
    readonly type: 'color';
    readonly label: "Lagging span color";
    readonly default: string;
  };
  readonly upColor: {
    readonly type: 'color';
    readonly label: "Leading span A color";
    readonly default: string;
  };
  readonly downColor: {
    readonly type: 'color';
    readonly label: "Leading span B color";
    readonly default: string;
  };
  readonly opacity: {
    readonly type: 'integer';
    readonly label: "Fill opacity, %";
    readonly default: number;
    readonly min: 0;
    readonly max: 100;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>;
export function indicators<const A extends Available>(options: IndicatorsOptions<A, IndicatorSets<readonly PresetSet<Offered<A>>[]>> & {
  readonly sets: IndicatorSets;
}): ChartModule<'indicators', IndicatorsApi<Offered<A>, A> & {
  readonly sets: SetsApi<Offered<A>>;
}, {
  active: readonly ActiveIndicator[];
}>;
export function indicators<const A extends Available, S extends IndicatorSets<readonly PresetSet<Offered<A>>[]> | undefined = undefined>(options: IndicatorsOptions<A, S>): ChartModule<'indicators', IndicatorsApi<Offered<A>, A> & (S extends IndicatorSets ? {
  readonly sets: SetsApi<Offered<A>>;
} : unknown), {
  active: readonly ActiveIndicator[];
}>;
export const kama: Defined<"kama", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly fast: {
    readonly type: 'integer';
    readonly label: "Fast length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly slow: {
    readonly type: 'integer';
    readonly label: "Slow length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>;
export const keltnerChannels: Defined<"keltner-channels", {
  readonly middleColor: {
    readonly type: 'color';
    readonly label: "Middle color";
    readonly default: string;
  };
  readonly bandColor: {
    readonly type: 'color';
    readonly label: "Band color";
    readonly default: string;
  };
  readonly fillColor: {
    readonly type: 'color';
    readonly label: "Fill color";
    readonly default: string;
  };
  readonly opacity: {
    readonly type: 'integer';
    readonly label: "Fill opacity, %";
    readonly default: number;
    readonly min: 0;
    readonly max: 100;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly multiplier: {
    readonly type: "number";
    readonly label: "Multiplier";
    readonly default: 2;
    readonly min: 0.1;
    readonly max: 50;
  };
  readonly atrLength: {
    readonly type: 'integer';
    readonly label: "ATR length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
}>;
export const kst: Defined<"kst", {
  readonly rate1: {
    readonly type: 'integer';
    readonly label: "ROC length 1";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly rate2: {
    readonly type: 'integer';
    readonly label: "ROC length 2";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly rate3: {
    readonly type: 'integer';
    readonly label: "ROC length 3";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly rate4: {
    readonly type: 'integer';
    readonly label: "ROC length 4";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly mean1: {
    readonly type: 'integer';
    readonly label: "SMA length 1";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly mean2: {
    readonly type: 'integer';
    readonly label: "SMA length 2";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly mean3: {
    readonly type: 'integer';
    readonly label: "SMA length 3";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly mean4: {
    readonly type: 'integer';
    readonly label: "SMA length 4";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly signal: {
    readonly type: 'integer';
    readonly label: "Signal length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly signalColor: {
    readonly type: 'color';
    readonly label: "Signal color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>;
export const lsma: Defined<"lsma", Inputs>;
export const macd: Defined<"macd", {
  readonly fast: {
    readonly type: 'integer';
    readonly label: "Fast length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly slow: {
    readonly type: 'integer';
    readonly label: "Slow length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly signal: {
    readonly type: 'integer';
    readonly label: "Signal length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly macdColor: {
    readonly type: 'color';
    readonly label: "MACD color";
    readonly default: string;
  };
  readonly macdWidth: {
    readonly type: 'number';
    readonly label: "MACD line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
  readonly signalColor: {
    readonly type: 'color';
    readonly label: "Signal color";
    readonly default: string;
  };
  readonly signalWidth: {
    readonly type: 'number';
    readonly label: "Signal line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>;
export const massIndex: Defined<"mass-index", {
  readonly smoothing: {
    readonly type: 'integer';
    readonly label: "EMA length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>;
export const mfi: Defined<"mfi", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>;
export const momentum: Defined<"momentum", {
  readonly length: ReturnType<typeof lengthOf<'Length'>>;
  readonly color: ReturnType<typeof colorOf<'Color'>>;
  readonly width: ReturnType<typeof widthOf<'Line width'>>;
}>;
export const obv: Defined<"obv", {
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>;
export const parabolicSar: Defined<"parabolic-sar", {
  readonly step: {
    readonly type: "number";
    readonly label: "Step";
    readonly default: 0.02;
    readonly min: 0.001;
    readonly max: 1;
  };
  readonly most: {
    readonly type: "number";
    readonly label: "Maximum";
    readonly default: 0.2;
    readonly min: 0.001;
    readonly max: 1;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly size: {
    readonly type: 'number';
    readonly label: "Point size";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>;
export const percentB: Defined<"percent-b", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly deviations: {
    readonly type: 'number';
    readonly label: 'Standard deviations';
    readonly default: 2;
    readonly min: 0.1;
    readonly max: 20;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>;
export const pivotPoints: Defined<"pivot-points", {
  readonly pivotColor: {
    readonly type: 'color';
    readonly label: "Pivot color";
    readonly default: string;
  };
  readonly resistanceColor: {
    readonly type: 'color';
    readonly label: "Resistance color";
    readonly default: string;
  };
  readonly supportColor: {
    readonly type: 'color';
    readonly label: "Support color";
    readonly default: string;
  };
  readonly size: {
    readonly type: 'number';
    readonly label: "Point size";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>;
export const ppo: Defined<"ppo", {
  readonly fast: {
    readonly type: 'integer';
    readonly label: "Fast length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly slow: {
    readonly type: 'integer';
    readonly label: "Slow length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly signal: {
    readonly type: 'integer';
    readonly label: "Signal length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly signalColor: {
    readonly type: 'color';
    readonly label: "Signal color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>;
export const priceVolumeTrend: Defined<"price-volume-trend", {
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>;
export const roc: Defined<"roc", {
  readonly length: ReturnType<typeof lengthOf<'Length'>>;
  readonly color: ReturnType<typeof colorOf<'Color'>>;
  readonly width: ReturnType<typeof widthOf<'Line width'>>;
}>;
export const rsi: Defined<"rsi", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>;
export const sma: Defined<"sma", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>;
export const smma: Defined<"smma", Inputs>;
export const standardDeviation: Defined<"standard-deviation", {
  readonly length: ReturnType<typeof lengthOf<'Length'>>;
  readonly color: ReturnType<typeof colorOf<'Color'>>;
  readonly width: ReturnType<typeof widthOf<'Line width'>>;
}>;
export const stochastic: Defined<"stochastic", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly smoothing: {
    readonly type: 'integer';
    readonly label: "%K smoothing";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly signal: {
    readonly type: 'integer';
    readonly label: "%D length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly kColor: {
    readonly type: 'color';
    readonly label: "%K color";
    readonly default: string;
  };
  readonly kWidth: {
    readonly type: 'number';
    readonly label: "%K line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
  readonly dColor: {
    readonly type: 'color';
    readonly label: "%D color";
    readonly default: string;
  };
  readonly dWidth: {
    readonly type: 'number';
    readonly label: "%D line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>;
export const stochasticRsi: Defined<"stochastic-rsi", {
  readonly rsiLength: {
    readonly type: 'integer';
    readonly label: "RSI length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly length: {
    readonly type: 'integer';
    readonly label: "Stochastic length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly smoothing: {
    readonly type: 'integer';
    readonly label: "%K smoothing";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly signal: {
    readonly type: 'integer';
    readonly label: "%D length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly kColor: {
    readonly type: 'color';
    readonly label: "%K color";
    readonly default: string;
  };
  readonly dColor: {
    readonly type: 'color';
    readonly label: "%D color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>;
export const supertrend: Defined<"supertrend", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "ATR length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly multiplier: {
    readonly type: "number";
    readonly label: "Multiplier";
    readonly default: 3;
    readonly min: 0.1;
    readonly max: 50;
  };
  readonly upColor: {
    readonly type: 'color';
    readonly label: "Up color";
    readonly default: string;
  };
  readonly downColor: {
    readonly type: 'color';
    readonly label: "Down color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>;
export const tema: Defined<"tema", Inputs>;
export const trix: Defined<"trix", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly signal: {
    readonly type: 'integer';
    readonly label: "Signal length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly signalColor: {
    readonly type: 'color';
    readonly label: "Signal color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>;
export const trueStrength: Defined<"true-strength-index", {
  readonly long: {
    readonly type: 'integer';
    readonly label: "Long length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly short: {
    readonly type: 'integer';
    readonly label: "Short length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly signal: {
    readonly type: 'integer';
    readonly label: "Signal length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly signalColor: {
    readonly type: 'color';
    readonly label: "Signal color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>;
export const ulcerIndex: Defined<"ulcer-index", {
  readonly length: ReturnType<typeof lengthOf<'Length'>>;
  readonly color: ReturnType<typeof colorOf<'Color'>>;
  readonly width: ReturnType<typeof widthOf<'Line width'>>;
}>;
export const ultimateOscillator: Defined<"ultimate-oscillator", {
  readonly short: {
    readonly type: 'integer';
    readonly label: "Short length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly middle: {
    readonly type: 'integer';
    readonly label: "Middle length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly long: {
    readonly type: 'integer';
    readonly label: "Long length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>;
export const volumeOscillator: Defined<"volume-oscillator", {
  readonly fast: {
    readonly type: 'integer';
    readonly label: "Fast length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly slow: {
    readonly type: 'integer';
    readonly label: "Slow length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly signal: {
    readonly type: 'integer';
    readonly label: "Signal length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly signalColor: {
    readonly type: 'color';
    readonly label: "Signal color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>;
export const vortex: Defined<"vortex", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly plusColor: {
    readonly type: 'color';
    readonly label: "+VI color";
    readonly default: string;
  };
  readonly minusColor: {
    readonly type: 'color';
    readonly label: "-VI color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>;
export const vwap: Defined<"vwap", {
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>;
export const vwma: Defined<"vwma", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>;
export const williamsR: Defined<"williams-r", {
  readonly length: {
    readonly type: 'integer';
    readonly label: "Length";
    readonly default: number;
    readonly min: 1;
    readonly max: 500;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>;
export const wma: Defined<"wma", Inputs>;
export const zigzag: Defined<"zigzag", {
  readonly deviation: {
    readonly type: "number";
    readonly label: "Smallest move, %";
    readonly default: 5;
    readonly min: 0.01;
    readonly max: 90;
  };
  readonly color: {
    readonly type: 'color';
    readonly label: "Color";
    readonly default: string;
  };
  readonly lastColor: {
    readonly type: 'color';
    readonly label: "Color of the last line";
    readonly default: string;
  };
  readonly width: {
    readonly type: 'number';
    readonly label: "Line width";
    readonly default: number;
    readonly min: 0.5;
    readonly max: 10;
  };
}>;
// Not exported by @candlespan/indicators, but part of the types above:
function colorOf<const Label extends string>(label: Label, color: string): {
  readonly type: 'color';
  readonly label: Label;
  readonly default: string;
};
function lengthOf<const Label extends string>(label: Label, length: number): {
  readonly type: 'integer';
  readonly label: Label;
  readonly default: number;
  readonly min: 1;
  readonly max: 500;
};
function widthOf<const Label extends string>(label: Label, width?: number): {
  readonly type: 'number';
  readonly label: Label;
  readonly default: number;
  readonly min: 0.5;
  readonly max: 10;
};
interface OwnInputs<D extends InputDefinitions> {
  readonly plots: Readonly<Record<string, Plot<keyof D & string>>>;
  readonly fills?: readonly PlotFill<keyof D & string>[] | undefined;
}
interface Rules<D extends InputDefinitions = InputDefinitions> {
  validate?(inputs: InputValuesOf<D>): string | null;
  read?(saved: Readonly<Record<string, unknown>>): Readonly<Record<string, unknown>>;
}
interface Scaled {
  readonly scales?: boolean | undefined;
}
interface Shifted<Input extends string> {
  readonly ahead?: number | Input | undefined;
  readonly back?: number | Input | undefined;
}
interface Surface {
  readonly isOpen: boolean;
  open(at?: HTMLElement): void;
  close(): void;
}
type ControlPlace = 'top' | 'end' | HTMLElement;
type IdIn<S extends IndicatorSource> = S['state']['groups'][number]['indicators'][number]['id'];
type InputValue = number | string | boolean;
type Inputs = {
  readonly length: ReturnType<typeof lengthOf<'Length'>>;
  readonly color: ReturnType<typeof colorOf<'Color'>>;
  readonly width: ReturnType<typeof widthOf<'Line width'>>;
};
type InputsOf<I extends IndicatorDefinition> = I extends IndicatorDefinition ? keyof I['inputs'] extends never ? Readonly<Record<string, never>> : InputValuesOf<I['inputs']> : never;
type Offered<A extends Available> = A extends IndicatorSource ? IndicatorDefinition<IdIn<A>> : A extends IndicatorDefinition ? A : never;
type PlotList = ArrayLike<number | null> | ArrayLike<string | null>;
type ValueOf<I extends InputDefinition> = I extends {
  type: 'integer' | 'number';
} ? number : I extends {
  type: 'switch';
} ? boolean : I extends {
  type: 'choice';
  options: readonly (infer Option)[];
} ? Option : I extends {
  type: 'source';
} ? PriceName : string;
type WithId<I extends IndicatorDefinition, Id> = I extends {
  readonly id: infer Own;
} ? (Id extends Own ? I : never) : never;
type WithoutColors<D extends InputDefinitions> = { readonly [Name in keyof D as D[Name]['type'] extends 'color' ? never : Name]: InputValuesOf<D>[Name]; };
```

## @candlespan/indicators/math

```ts
export { Bar } from '@candlespan/core'
export type PriceName = 'open' | 'high' | 'low' | 'close' | 'median' | 'typical' | 'mean';
export function averageKnown(values: Values, average: (values: Values) => number[]): number[];
export function deviation(values: Values, length: number, means: Values): number[];
export const exponentialAverage: (values: readonly number[], length: number, from?: number) => number[];
export const highest: (values: Values, length: number) => number[];
export const lowest: (values: Values, length: number) => number[];
export const pricesOf: (bars: readonly Bar[], name: PriceName) => number[];
export const relativeStrength: (values: readonly number[], length: number, complete: boolean) => number[];
export function simpleAverage(values: readonly number[], length: number): number[];
export const trueRange: (bars: readonly Bar[]) => number[];
export function weightedAverage(values: Values, length: number): number[];
export const wilderAverage: (values: readonly number[], length: number) => number[];
// Not exported by @candlespan/indicators/math, but part of the types above:
type Values = readonly number[];
```

## @candlespan/indicators/sets

```ts
export { ChartError } from '@candlespan/core'
export interface IndicatorSets<out Presets extends readonly PresetSet[] = readonly PresetSet[]> {
  readonly presets: Presets;
  attach(host: SetsHost): SetsPart;
}
export type IndicatorSetsOptions<Presets extends readonly PresetSet[] = readonly PresetSet[]> = {
  readonly available?: Presets | undefined;
  readonly onError?: ((error: ChartError) => void) | undefined;
} & ({
  readonly user: string;
  readonly storage?: undefined;
} | {
  readonly storage: SetStorage | null;
  readonly user?: undefined;
});
export interface PresetSet<I extends IndicatorDefinition = IndicatorDefinition> {
  readonly id: string;
  readonly name: string;
  readonly active: readonly (StartIndicator<I> & {
    readonly key?: undefined;
    readonly hidden?: boolean | undefined;
  })[];
}
export interface SavedSet {
  readonly id: string;
  readonly name: string;
  readonly active: readonly SetEntry[];
}
export type SetAnswer = SetRow | {
  readonly refused: ShownText;
};
export interface SetBook {
  readonly version: 1;
  readonly sets: readonly SavedSet[];
  readonly defaultId: string | null;
}
export interface SetCall {
  readonly signal: AbortSignal;
}
export interface SetChange {
  readonly id: 'sets';
  readonly basedOn: number;
  readonly value: SetBook;
}
export interface SetEntry {
  readonly id: string;
  readonly name?: string | undefined;
  readonly hidden?: boolean | undefined;
  readonly inputs?: InputValues | undefined;
  readonly pane?: 'main' | 'own' | undefined;
  readonly versionId?: string | undefined;
  readonly original?: Readonly<Record<string, unknown>> | undefined;
}
export interface SetItem extends SavedSet {
  readonly fixed: boolean;
}
export interface SetReview {
  readonly reasons: readonly string[];
  readonly active: readonly SetEntry[];
  readonly apply: (() => void) | null;
}
export interface SetRow {
  readonly id: 'sets';
  readonly rev: number;
  readonly at: number;
  readonly value: SetBook;
}
export interface SetStorage {
  load(call: SetCall): Promise<SetAnswer>;
  save(change: SetChange, call: SetCall): Promise<SetAnswer>;
  watch?(changed: () => void): () => void;
}
export interface SetsApi<I extends IndicatorDefinition = IndicatorDefinition> extends Surface {
  readonly now: SetsNow;
  watch(listener: () => void): () => void;
  use(item: SetItem): SetReview | null;
  save(name: string): Promise<SetItem>;
  rename(item: SetItem, name: string): Promise<SetItem>;
  replace(item: SetItem): Promise<SetItem>;
  remove(item: SetItem): Promise<void>;
  setDefault(item: SetItem | null): Promise<void>;
  reload(): Promise<void>;
  update(changes: {
    readonly available?: readonly PresetSet<I>[] | undefined;
  }): void;
}
export interface SetsNow {
  readonly available: readonly SetItem[];
  readonly defaultId: string | null;
  readonly loading: boolean;
  readonly saving: boolean;
  readonly problem: string | null;
  readonly canSave: boolean;
}
export { ShownText } from '@candlespan/indicators'
export function indicatorSets<const Presets extends readonly PresetSet[] = readonly []>(options: IndicatorSetsOptions<Presets>): IndicatorSets<Presets>;
// Not exported by @candlespan/indicators/sets, but part of the types above:
class ActiveList {
  constructor(available: readonly AnyIndicator[], store: ListStore, flawed?: (at: number, why: Error, isShown: boolean) => void, sources?: Sources, denied?: Denied);
  preview(entry: KeyedIndicator): ListItem;
  get items(): readonly ActiveItem[];
  get entries(): readonly ListItem[];
  setAvailable(available: readonly AnyIndicator[], denied?: Denied): void;
  refresh(): void;
  add(id: string, inputs?: InputValues): ListItem;
  entryOf(id: string, inputs?: InputValues): KeyedIndicator;
  change(key: string, inputs: InputValues): void;
  hide(key: string, isHidden: boolean): void;
  remove(key: string): void;
  put(active: readonly KeyedIndicator[] | undefined, home?: Home): void;
  show(): void;
  watch(listener: (isNews: boolean) => void): () => void;
}
class Catalog {
  constructor(changed: () => void, report: (cause: unknown) => void);
  set(available: readonly (Indicator | LaterIndicator | IndicatorSource)[]): void;
  find(id: string): Found;
  get groups(): readonly Group[];
  unfinishedOf(source: IndicatorSource): readonly {
    readonly id: string;
    readonly name: string;
    readonly note: ShownText;
  }[];
  reload(id: string): void;
  destroy(): void;
}
interface ActiveItem {
  readonly key: string;
  readonly entry: KeyedIndicator;
  readonly indicator: AnyIndicator;
  readonly inputs: InputValues;
  readonly source: IndicatorSource | null;
}
interface Group {
  readonly title: ShownText | null;
  readonly indicators: readonly MenuEntry[];
  readonly source: IndicatorSource | null;
  readonly status: 'ready' | 'loading' | 'not loaded';
}
interface Keyed {
  readonly key: string;
}
interface ListItem_2 {
  readonly key: string;
  readonly label: string;
}
interface ListStore {
  readonly now: readonly KeyedIndicator[];
  readonly from: 'page' | Home;
  readonly opened: number;
  set(active: readonly KeyedIndicator[] | undefined, home?: Home): void;
}
interface MenuItem extends ListItem_2 {
  readonly icon?: string | undefined;
  readonly box?: 16 | 24 | undefined;
  readonly choice?: {
    readonly is: 'toggle' | 'one';
    readonly on: boolean;
  } | undefined;
  readonly off?: string | undefined;
  readonly note?: string | undefined;
  readonly locked?: string | undefined;
  readonly words?: string | undefined;
  readonly star?: {
    readonly on: boolean;
    readonly label: string;
  } | undefined;
  readonly leads?: boolean | undefined;
  readonly line?: boolean | undefined;
  readonly heading?: string | undefined;
}
interface MenuOpener {
  readonly host: HTMLElement;
  place(width: number): Partial<CSSStyleDeclaration>;
  focus(): void;
  readonly back?: {
    readonly label: string;
    open(): void;
  } | undefined;
}
interface SetsHost {
  readonly chart: ModuleChart;
  readonly list: ActiveList;
  readonly store: ListStore;
  readonly catalog: Pick<Catalog, 'find' | 'reload'>;
  readonly undo: UndoOfLists<ListItem, UsedSet, KeyedIndicator>;
  options(): {
    readonly available: readonly Available[];
    readonly denied: Denied;
  };
  canChange(): boolean;
  hasMenu(): boolean;
}
interface SetsPart {
  readonly api: SetsApi;
  readonly item: () => MenuItem;
  open(at: MenuOpener): void;
  show(): void;
  end(): void;
}
interface Undo<Item, More extends object = never> {
  readonly last: {
    readonly is: 'removed';
    readonly item: Item;
  } | {
    readonly is: 'reset';
  } | More | null;
  readonly canReset: boolean;
  remove(key: string): void;
  reset(): void;
  undo(): void;
}
interface UndoOfLists<Item, More extends object, Entry> extends Undo<Item, More> {
  put(entries: readonly Entry[], what: More, isStored?: boolean): void;
  step(what: More, run: () => void): void;
  forget(): void;
}
interface UsedSet {
  readonly is: 'set';
  readonly name: string;
}
interface WaitingItem {
  readonly key: string;
  readonly entry: KeyedIndicator;
  readonly name: string | null;
  readonly why: 'inputs' | 'denied' | Exclude<Found['is'], 'there'>;
  readonly says?: ShownText | undefined;
}
type Denied = Readonly<Record<string, string>>;
type Found = {
  readonly is: 'there';
  readonly definition: LaterIndicator;
  readonly source: IndicatorSource;
} | {
  readonly is: 'unfinished';
  readonly name: string;
  readonly note: ShownText;
} | {
  readonly is: 'loading';
  readonly source: IndicatorSource;
} | {
  readonly is: 'not loaded';
  readonly reason: ShownText | null;
  readonly source: IndicatorSource;
} | {
  readonly is: 'missing';
  readonly says: ShownText;
  readonly source: IndicatorSource;
} | {
  readonly is: 'unknown';
};
type KeyedIndicator = ActiveIndicator & Keyed;
type ListItem = ActiveItem | WaitingItem;
type MenuEntry = Pick<IndicatorDefinition, 'id' | 'name' | 'description' | 'keywords' | 'icon' | 'group'>;
type Sources = Pick<Catalog, 'find'>;
```

## @candlespan/indicators/volume-studies

```ts
export type ActiveStudy = Readonly<Study & {
  key: string;
}>;
export { ChartModule } from '@candlespan/core'
export type PickedId = 'fixed' | 'anchoredVwap';
export interface Profile {
  readonly from: number;
  readonly to: number;
  readonly rows: readonly ProfileRow[];
  readonly total: number;
  readonly point: ProfileRow | null;
  readonly area: {
    readonly low: number;
    readonly high: number;
  } | null;
  readonly bars: number;
  readonly covered: number;
  readonly byPrice: number;
  readonly open: boolean;
}
export interface ProfileRow {
  readonly low: number;
  readonly high: number;
  readonly volume: number;
}
export type ProfileStyle = Changes<{
  color: string;
  side: 'left' | 'right';
  width: number;
  rows: number;
  area: number;
  lines: boolean;
}>;
export interface ProfileValues {
  readonly id: 'visible' | 'sessions' | 'fixed';
  readonly profiles: readonly Profile[];
}
export type Study = {
  readonly hidden?: boolean | undefined;
} & ({
  readonly id: 'visible' | 'sessions';
  readonly inputs?: ProfileStyle | undefined;
} | (Start & {
  readonly id: 'fixed';
  readonly to: number;
  readonly inputs?: ProfileStyle | undefined;
}) | (Start & {
  readonly id: 'anchoredVwap';
  readonly inputs?: VwapStyle | undefined;
}));
export type StudyChanges<Id extends Study['id'] = Study['id']> = Id extends Id ? Changes<ChangesById[Id]> : never;
export type StudyValues = {
  readonly symbolId: string;
  readonly interval: Interval;
} & (ProfileValues | VwapValues);
export type VolumeDetail = {
  readonly time: number;
} & ({
  readonly prices: readonly {
    readonly price: number;
    readonly volume: number;
  }[];
  readonly bars?: undefined;
} | {
  readonly bars: readonly Required<Pick<Bar, 'low' | 'high' | 'volume'>>[];
  readonly prices?: undefined;
});
export interface VolumeRequest {
  readonly symbolId: string;
  readonly interval: Interval;
  readonly times: readonly number[];
}
export interface VolumeSource {
  getVolume(request: VolumeRequest, signal: AbortSignal): readonly VolumeDetail[] | Promise<readonly VolumeDetail[]>;
}
export interface VolumeStudiesApi {
  readonly active: readonly ActiveStudy[];
  watch(listener: () => void): () => void;
  add<S extends Study>(study: S): ActiveStudy & {
    readonly id: S['id'];
  };
  change<Id extends Study['id']>(item: ActiveStudy & {
    readonly id: Id;
  }, changes: StudyChanges<Id>): void;
  readonly now: {
    readonly picking: PickedId | null;
  };
  use(id: PickedId | null): void;
  remove(item: ActiveStudy): void;
  undo(): void;
  update(options: VolumeStudiesLiveOptions): void;
  valuesOf(item: ActiveStudy): StudyValues | null;
  watchValues(item: ActiveStudy, listener: (values: StudyValues | null) => void): () => void;
}
export type VolumeStudiesLiveOptions = Changes<{
  available: readonly Study['id'][];
  controls: boolean;
  defaults: ProfileStyle;
  vwap: VwapStyle;
  source: VolumeSource;
}>;
export type VolumeStudiesOptions = VolumeStudiesLiveOptions & {
  readonly initial?: readonly Study[] | undefined;
};
export type VwapStyle = Changes<{
  color: string;
  lineWidth: number;
}>;
export interface VwapValues {
  readonly id: 'anchoredVwap';
  readonly time: number;
  readonly value: number | null;
  readonly open: boolean;
}
export function volumeStudies(options?: VolumeStudiesOptions): ChartModule<'volumeStudies', VolumeStudiesApi, {
  active: readonly ActiveStudy[];
}>;
// Not exported by @candlespan/indicators/volume-studies, but part of the types above:
interface ChangesById {
  visible: {
    hidden: boolean;
    inputs: ProfileStyle;
  };
  sessions: ChangesById['visible'];
  fixed: ChangesById['visible'] & {
    from: number;
    to: number;
  };
  anchoredVwap: {
    hidden: boolean;
    inputs: VwapStyle;
    from: number;
  };
}
interface Start {
  readonly from: number;
  readonly symbolId?: string | undefined;
  readonly interval?: Interval | undefined;
}
```

## @candlespan/indicators/volume

```ts
export { ChartModule } from '@candlespan/core'
export { SettingsApi } from '@candlespan/core'
export type VolumeOptions = Changes<VolumeSettings>;
export interface VolumeSettings {
  pane: 'own' | 'main';
  color: 'neutral' | 'direction';
  height: number;
  opacity: number;
  legend: boolean;
}
export function volume(options?: VolumeOptions): ChartModule<'volume', SettingsApi<VolumeSettings>, VolumeSettings>;
```

## @candlespan/indicators/i18n/de

```ts
export { Language } from '@candlespan/core'
export const de: Language;
```

## @candlespan/indicators/i18n/es

```ts
export { Language } from '@candlespan/core'
export const es: Language;
```

## @candlespan/indicators/i18n/fr

```ts
export { Language } from '@candlespan/core'
export const fr: Language;
```

## @candlespan/indicators/i18n/it

```ts
export { Language } from '@candlespan/core'
export const it: Language;
```

## @candlespan/indicators/i18n/ja

```ts
export { Language } from '@candlespan/core'
export const ja: Language;
```

## @candlespan/indicators/i18n/ko

```ts
export { Language } from '@candlespan/core'
export const ko: Language;
```

## @candlespan/indicators/i18n/pl

```ts
export type IndicatorText = keyof typeof polish.texts;
export { Language } from '@candlespan/core'
export const pl: Language;
// Not exported by @candlespan/indicators/i18n/pl, but part of the types above:
const polish: Readonly<{
  locale: "pl";
  texts: Readonly<{ /* all texts */ }>;
}>;
```

## @candlespan/indicators/i18n/pt-BR

```ts
export { Language } from '@candlespan/core'
export const ptBR: Language;
```

## @candlespan/indicators/i18n/ru

```ts
export { Language } from '@candlespan/core'
export const ru: Language;
```

## @candlespan/indicators/i18n/tr

```ts
export { Language } from '@candlespan/core'
export const tr: Language;
```

## @candlespan/indicators/i18n/zh-CN

```ts
export { Language } from '@candlespan/core'
export const zhCN: Language;
```
