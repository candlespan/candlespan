import type { ChoiceField, Field } from './controls/inputs.ts';

/** 'layout', the default: each layout has its own. 'person': the same in all layouts and charts of this trader. */
export type Home = 'layout' | 'person';

/**
 * One thing that a trader can set in a module. Its key and its meaning never change, because it is stored for years: a new
 * meaning is a new key.
 */
export type Setting<T> = (Kept<T> | FieldFor<T>) & { readonly home?: Home | undefined };

/** A value that no field can show, such as a list. */
export interface Kept<T> {
  /** Plain JSON. Counts until the trader has set something. */
  readonly default: T;
  /**
   * Gets what was stored, maybe long ago or by a newer version. Returns what can be used, or throws the reason. An entry
   * with a `key` that it leaves out of a list stays stored, at its place.
   */
  read(value: unknown): T;
}

type IsAny<T> = 0 extends 1 & T ? true : false;
type FieldFor<T> =
  IsAny<T> extends true
    ? Field
    : [T] extends [number]
      ? Extract<Field, { default: number }>
      : [T] extends [boolean]
        ? Extract<Field, { default: boolean }>
        : [T] extends [string]
          ? string extends T
            ? Extract<Field, { type: 'color' | 'text' }> | ChoiceField<string>
            : ChoiceField<T>
          : never;

/** `undefined` for a key takes it back. A missing key stays. */
export type Changes<Set extends object> = { readonly [Key in keyof Set]?: Set[Key] | undefined };

/** `ModuleChart.settings`: the values of one module in one chart. */
export interface ModuleSettings<Set extends object> {
  /** What counts: that of the trader, or else that of the page. The same object until something changes. */
  readonly now: Readonly<Set>;
  /** Where each value comes from. A form shows "Default" if it is not 'page'. */
  readonly from: { readonly [Key in keyof Set]: 'page' | Home };
  /** What the page has taken from the trader: `set` throws for it, so a form leaves it out. */
  readonly fixed: readonly string[];
  /** How often the page has opened another layout with `chart.open`. An undo of before would put its value into this one. */
  readonly opened: number;
  /** Calls it now, and after every change, whoever made it. */
  watch(listener: () => void): void;
  /**
   * For the trader, so it is stored: a value stays in the home where it counts now, a new one goes to the home of the
   * table. Or all of them go to `home`. `undefined` takes a value back from there, as the button "Default": from the
   * layout to that of the person, from the person to that of the page. What does not fit throws. Then nothing has changed.
   */
  set(changes: Changes<Set>, home?: Home): void;
  /** For the page, in this chart. Never stored, and what the trader has set stays. */
  setDefaults(changes: Changes<Set>): void;
}

/** A module as a form sees it. `name` and `title` as in `ChartModule`. */
export interface ModuleTable {
  readonly name: string;
  readonly title: string;
  /** Without those that have a `read`. A form leaves out what is `fixed` too. */
  readonly fields: Readonly<Record<string, Field>>;
  /** `watch` ends with the module that has asked. */
  readonly settings: ModuleSettings<Record<string, unknown>>;
}

/** What `chart.modules.<name>` has for a module with settings. For a button or a form of your own. */
export interface SettingsApi<Set extends object> {
  readonly now: Readonly<Set>;
  /** 'page': the trader has not set it. */
  readonly from: ModuleSettings<Set>['from'];
  /** Calls it now, and after every change, whoever made it. Returns the end of it. */
  watch(listener: () => void): () => void;
  /** For the trader, as a button of ours, see `ModuleSettings.set`. */
  set(changes: Changes<Set>, home?: Home): void;
  /** For the page: what counts until the trader sets something. A trader who has set it already sees no change. */
  update(changes: Changes<Set>): void;
}
