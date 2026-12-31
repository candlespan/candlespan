// What a trader can set in a module, and the types that follow from its table.
import {
  createChart,
  type AnyModule,
  type ChartModule,
  type ChartOptions,
  type Datafeed,
  type ModuleChart,
  type SavedChart,
  type SettingName,
  type SettingsApi,
} from '../../src/index.ts';
import { volume, type VolumeSettings } from '../../src/volume.ts';

export interface LevelSettings {
  prices: readonly number[];
  width: number;
  line: 'solid' | 'dashed';
}
declare const settings: ModuleChart<LevelSettings>['settings'];

export function levels(): ChartModule<'acme-levels', { add(price: number): void }, LevelSettings> {
  return {
    name: 'acme-levels',
    settings: {
      width: { type: 'number', label: 'Width', default: 1, min: 0.5, max: 10, home: 'person' },
      line: { type: 'choice', label: 'Line', options: ['solid', 'dashed'], default: 'solid' },
      prices: {
        default: [],
        read(value) {
          if (Array.isArray(value) && value.every(Number.isFinite)) {
            return value;
          }
          throw new TypeError('needs a list of numbers');
        },
      },
    },
    attach: ({ settings }) => ({ api: { add: (price) => settings.set({ prices: [...settings.now.prices, price] }) } }),
  };
}

// `now`, `from` and `set` follow from the table.
settings.now.line satisfies 'solid' | 'dashed';
settings.from.width satisfies 'page' | 'layout' | 'person';
settings.set({ width: 2, line: undefined }, 'person');
// @ts-expect-error a text for a number
settings.set({ width: '1' });
// @ts-expect-error a typo
settings.set({ with: 1 });
// @ts-expect-error no such home
settings.set({ width: 1 }, 'user');
// @ts-expect-error only `set` changes it
settings.now.width = 2;

export const half: ChartModule<'half', never, { width: number; on: boolean }> = {
  name: 'half',
  // @ts-expect-error a setting of the interface is missing in the table
  settings: { width: { type: 'number', label: 'Width', default: 1 } },
  attach() {},
};
export const wrong: ChartModule<'wrong', never, { width: number }> = {
  name: 'wrong',
  // @ts-expect-error a switch for a number
  settings: { width: { type: 'switch', label: 'Width', default: true } },
  attach() {},
};
export const option: ChartModule<'option', never, { line: 'solid' }> = {
  name: 'option',
  // @ts-expect-error an option that the setting cannot be
  settings: { line: { type: 'choice', label: 'Line', options: ['dots'], default: 'dots' } },
  attach() {},
};
export const first: ChartModule<'first', never, { width: number }> = {
  name: 'first',
  // @ts-expect-error a default of another type
  settings: { width: { type: 'number', label: 'Width', default: 'x' } },
  attach() {},
};
export const read: ChartModule<'read', never, { list: readonly number[] }> = {
  name: 'read',
  // @ts-expect-error a text for a list
  settings: { list: { default: [], read: String } },
  attach() {},
};

// Volume, as a page gets it.
declare const columns: SettingsApi<VolumeSettings>;
export const sameApi: ChartModule<'volume', typeof columns, VolumeSettings> = volume({ height: 0.3 });
columns.now.pane satisfies 'own' | 'main';
columns.set({ height: 0.5, legend: undefined });
// @ts-expect-error a text for a number
columns.set({ height: '1' });
// @ts-expect-error a typo
columns.set({ hight: 1 });
// @ts-expect-error an option of the chart
columns.update({ grid: false });

// What is saved has the names of the modules and of their settings.
interface Size {
  size: number;
}
declare const box: ChartModule<'box', SettingsApi<Size>, Size>;
declare const lazy: () => Promise<ChartModule<'lazy', never, Size>>;
declare const titled: { title: string; load(): Promise<ChartModule<'titled', never, Size>> };
declare const bare: ChartModule<'bare', { go(): void }>;
type Entries = typeof box | ReturnType<typeof levels> | typeof lazy | typeof titled | typeof bare;
declare const saved: SavedChart<Entries>;
saved.layout?.['acme-levels']?.prices satisfies readonly number[] | undefined;
saved.person?.lazy?.size satisfies number | undefined;
saved.layout?.titled?.size satisfies number | undefined;
// @ts-expect-error a module without settings
saved.layout?.bare;
export const given: SavedChart<Entries>[] = [
  { layout: { box: { size: 1 } } },
  // @ts-expect-error a wrong name
  { layout: { box: { sise: 1 } } },
  // @ts-expect-error a wrong value
  { layout: { 'acme-levels': { prices: '47' } } },
];
export const names: SettingName<Entries>[] = [
  'acme-levels.width',
  'lazy.size',
  // @ts-expect-error a typo
  'acme-levels.with',
];
export const anything: SavedChart = { layout: { any: { size: 1 } } };

// Any module goes into a list of any, and an untyped one keeps the names of the others.
export const list: readonly AnyModule[] = [levels(), box, bare];
declare const untyped: () => Promise<any>;
declare const mixed: SavedChart<typeof box | typeof untyped>;
mixed.layout?.box?.size satisfies number | undefined;

type Takes<T> = { [K in keyof T]-?: undefined } extends T ? true : false;
export const changes: Takes<Parameters<typeof settings.set>[0]> = true;

// Over the options of the page.
export const over: ChartModule = {
  name: 'over',
  attach({ setOptions, watchOptions }) {
    setOptions({ grid: false, prices: undefined, modules: true, up: '#00c8ff', timezone: 'exchange' });
    setOptions(null);
    // @ts-expect-error one switch for both lines
    setOptions({ grid: { vertical: true } });
    // @ts-expect-error an option that is no choice of a trader
    setOptions({ symbol: 'AAPL' });
    watchOptions(({ grid, theme }) => [grid satisfies boolean | undefined, theme.background satisfies string]);
  },
};

// What a page does not let traders change: names of modules in the list, also of one that loads later.
declare const datafeed: Datafeed;
declare const place: HTMLElement;
const base = { symbol: 'A', interval: '1D', datafeed } as const;
const later = async () => box;
const held = createChart(place, {
  ...base,
  modules: [volume(), later, levels()],
  fixed: ['volume.height', 'box.size', 'acme-levels.width'],
});
held.update({ fixed: undefined });
held.update({ fixed: ['volume.pane'] });
// @ts-expect-error a typo
createChart(place, { ...base, modules: [volume()], fixed: ['volume.heigth'] });
// @ts-expect-error a module that is not in the list
held.update({ fixed: ['quote.since'] });
export const wrapper: ChartOptions = { ...base, fixed: ['any.name'] };
