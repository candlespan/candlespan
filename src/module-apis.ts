import type { AnyModule, ChartModule, ModuleChart, ModuleEntry } from './module-types.ts';

// How the type of a chart follows from its modules. `E` is a union of the entries of its list.

type IsAny<T> = 0 extends 1 & T ? true : false;

/** An untyped module makes the whole union `any`. Then every name is possible. */
type Named<E> =
  IsAny<E> extends true
    ? { name: string; api: any }
    : // One by one: in a union with a module that loads as `any`, the others would be lost.
      E extends unknown
      ? NamedModule<ModuleOf<E>>
      : never;

type ModuleOf<E> = E extends AnyModule
  ? E
  : E extends (() => Promise<infer M>) | { load(): Promise<infer M> }
    ? M
    : never;

/** Nothing for a module without an API, nor for a name that can be any string: every typo would be a key. */
type NamedModule<M> =
  M extends ChartModule<infer Name, infer Api, any>
    ? string extends Name
      ? never
      : IsAny<Api> extends true
        ? { name: Name; api: Api }
        : unknown extends Api
          ? never
          : [Api] extends [never]
            ? never
            : { name: Name; api: Api }
    : never;

/** Undefined while the code of the module loads, after the module failed and after it left the list. */
export type ModuleApis<E extends ModuleEntry> = {
  readonly [M in Named<E> as M['name']]: M['api'] | undefined;
};

/** To read one that is not in the list now throws, so none of them is ever undefined. */
export type ReadyApis<E extends ModuleEntry> = {
  readonly [M in Named<E> as M['name']]: M['api'];
};

type WithTable<E> =
  IsAny<E> extends true ? { name: string; set: any } : E extends unknown ? TableOf<ModuleOf<E>> : never;

/** Nothing for a module without settings. */
type TableOf<M> = M extends { readonly name: infer Name extends string; attach(chart: ModuleChart<infer Set>): unknown }
  ? string extends Name
    ? never
    : IsAny<Set> extends true
      ? { name: Name; set: any }
      : keyof Set extends never
        ? never
        : { name: Name; set: Set }
  : never;

/** The settings of the modules that have a table, by name. Only what the trader has set, so everything can be missing. */
export type SavedModules<E extends ModuleEntry = any> = {
  readonly [M in WithTable<E> as M['name']]?:
    | { readonly [Key in keyof M['set']]?: M['set'][Key] | undefined }
    | undefined;
};

/** All that a trader has set in a chart, in its two homes. Plain JSON. */
export interface SavedChart<E extends ModuleEntry = any> {
  readonly layout?: SavedModules<E> | undefined;
  readonly person?: SavedModules<E> | undefined;
}

/** 'volume.height': the settings of the modules that a chart can have. Any text for one that can have any module. */
export type SettingName<E extends ModuleEntry> = ModuleEntry extends E ? string : NameIn<WithTable<E>>;
type NameIn<T> = T extends { name: infer Name extends string; set: infer Set }
  ? `${Name}.${keyof Set & string}`
  : never;
