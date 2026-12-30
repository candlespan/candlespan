// What else a page or a module fills in: what its server has left out may be `undefined` there too.
import type { InputDefinition, Plot } from '../../../src/indicators/define.ts';
import type { ActiveIndicator, IndicatorsOptions } from '../../../src/indicators/options.ts';
import type {
  Changes,
  ChartModule,
  ChoiceField,
  Field,
  Layer,
  ModuleChart,
  Setting,
} from '../../../src/module-types.ts';
import type { SymbolMatch, SymbolSearchOptions } from '../../../src/symbol-search/options.ts';
import type {
  ForeignConfig,
  ForeignHistoryMeta,
  ForeignSearchItem,
  ForeignSymbol,
} from '../../../src/tradingview/foreign-types.ts';
import type { Bar, BarsRequest, Language } from '../../../src/types.ts';
import type { VolumeOptions } from '../../../src/volume.ts';

type Takes<T> = { [K in keyof T]-?: undefined } extends T ? true : false;

export const bar: Takes<Pick<Bar, 'volume'>> = true;
export const request: Takes<Pick<BarsRequest, 'before'>> = true;
export const language: Takes<Language> = true;
export const match: Takes<Omit<SymbolMatch, 'symbol'>> = true;
export const volume: Takes<VolumeOptions> = true;
export const search: Takes<Omit<SymbolSearchOptions, 'search'>> = true;
export const indicators: Takes<Omit<IndicatorsOptions, 'available'>> = true;
export const active: Takes<Omit<ActiveIndicator, 'id'>> = true;

export const config: Takes<ForeignConfig> = true;
export const foreign: Takes<Omit<ForeignSymbol, 'name' | 'minmov' | 'pricescale' | 'timezone'>> = true;
export const meta: Takes<ForeignHistoryMeta> = true;
export const item: Takes<Omit<ForeignSearchItem, 'symbol'>> = true;

export const attached: Takes<Omit<ReturnType<ChartModule<'a', object>['attach']>, 'api'>> = true;
export const pane: Takes<NonNullable<Parameters<ModuleChart['addPane']>[0]>> = true;
export const layer: Takes<Pick<Layer, 'order' | 'history'>> = true;
export const limits: Takes<Pick<Extract<InputDefinition, { type: 'integer' | 'number' }>, 'min' | 'max'>> = true;
export const width: Takes<Pick<Extract<Plot, { type: 'line' }>, 'width'>> = true;

export const module: Takes<Pick<ChartModule, 'title' | 'settings'>> = true;
export const field: Takes<Pick<Extract<Field, { type: 'number' | 'integer' }>, 'min' | 'max'>> = true;
export const note: Takes<Pick<Extract<Field, { type: 'text' }>, 'max'>> = true;
export const choice: Takes<Pick<ChoiceField<'a' | 'b'>, 'labels'>> = true;
export const words: Takes<NonNullable<ChoiceField<'a' | 'b'>['labels']>> = true;
export const home: Takes<Pick<Setting<number>, 'home'>> = true;
export const settings: Takes<Changes<{ size: number }>> = true;
