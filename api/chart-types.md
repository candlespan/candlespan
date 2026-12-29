# @candlespan/chart-types

## @candlespan/chart-types

```ts
export { ChartModule } from '@candlespan/core'
export interface ChartTypeApi<T extends ChartTypeDefinition = ChartTypeDefinition> extends Surface {
  readonly now: TypeChoice<T['id']>;
  use(type: T['id'] | TypeChoice<T['id']>, options?: {
    readonly level?: number | undefined;
  }): void;
  update(options: Partial<ChartTypeLiveOptions<T>>): void;
}
export interface ChartTypeDefinition<Id extends string = string> {
  readonly id: Id;
  readonly name: string;
  readonly icon?: string | undefined;
  readonly derived?: boolean | undefined;
  readonly level?: boolean | undefined;
  readonly layer: ((settings: TypeSettings) => TypeLayer) | null;
}
export interface ChartTypeLiveOptions<T extends ChartTypeDefinition = ChartTypeDefinition> {
  available: readonly T[];
  onChange?: ((choice: TypeChoice<T['id']>) => void) | undefined;
  controls?: boolean | undefined;
  place?: ControlPlace | undefined;
  color?: string | undefined;
  lineWidth?: number | undefined;
}
export interface ChartTypeOptions<T extends ChartTypeDefinition = ChartTypeDefinition> extends ChartTypeLiveOptions<T> {
  initial?: T['id'] | TypeChoice | undefined;
}
export interface ChartTypeSettings<Id extends string = string> {
  now: TypeChoice<Id>;
}
export interface TypeChoice<Id extends string = string> {
  readonly id: Id;
  readonly level?: TypeLevel | undefined;
}
export interface TypeLevel {
  readonly symbol: string;
  readonly price: number;
  readonly lastBar?: LastBar | undefined;
}
export interface TypeSettings {
  readonly color: string | undefined;
  readonly lineWidth: number;
  readonly level: number | null;
}
export const area: ChartTypeDefinition<'area'>;
export const bars: ChartTypeDefinition<'bars'>;
export const baseline: ChartTypeDefinition<'baseline'>;
export const candles: ChartTypeDefinition<'candles'>;
export function chartType<const T extends ChartTypeDefinition>(options: ChartTypeOptions<T>): ChartModule<'chartType', ChartTypeApi<T>, ChartTypeSettings<T['id']>>;
export function defineChartType<const Id extends string>(type: ChartTypeDefinition<Id>): ChartTypeDefinition<Id>;
export const heikinAshi: ChartTypeDefinition<'heikin-ashi'>;
export const hollowCandles: ChartTypeDefinition<'hollow-candles'>;
export const line: ChartTypeDefinition<'line'>;
// Not exported by @candlespan/chart-types, but part of the types above:
interface LastBar {
  readonly time: number;
  readonly interval: Interval;
  readonly open: number;
}
interface Surface {
  readonly isOpen: boolean;
  open(at?: HTMLElement): void;
  close(): void;
}
interface TypeLayer extends Omit<Layer, 'legend'> {
  legend?(index: number): LegendRow | null;
}
type ControlPlace = 'top' | 'end' | HTMLElement;
```

## @candlespan/chart-types/scales

```ts
export { ChartModule } from '@candlespan/core'
export interface PriceScaleApi extends Surface {
  readonly now: Required<ScaleChoice>;
  use(choice: ScaleChoice): void;
  update(options: PriceScaleLiveOptions): void;
}
export interface PriceScaleLiveOptions {
  available?: readonly ('logarithmic' | 'percent' | 'index')[] | undefined;
  onChange?: ((choice: Required<ScaleChoice>) => void) | undefined;
  controls?: boolean | undefined;
  place?: ControlPlace | undefined;
}
export interface PriceScaleOptions extends PriceScaleLiveOptions {
  initial?: ScaleChoice | undefined;
}
export interface PriceScaleSettings {
  now: ScaleChoice;
}
export interface ScaleChoice {
  readonly scale?: ScaleName | undefined;
  readonly labels?: PriceLabels | undefined;
  readonly since?: string | null | undefined;
}
export { ScaleName } from '@candlespan/core'
export const index100: RelativeLabels;
export const percent: RelativeLabels;
export function priceScale(options?: PriceScaleOptions): ChartModule<'priceScale', PriceScaleApi, PriceScaleSettings>;
```
