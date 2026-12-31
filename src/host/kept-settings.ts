import { same } from '../chart/state-store.ts';
import { sameJson } from '../json.ts';
import type { Home } from '../settings-types.ts';
import { isObject } from '../tell-page.ts';
import { AttachedSettings } from './attached-settings.ts';
import { partsOf } from './settings-table.ts';

export type Values = Readonly<Record<string, unknown>>;

/** As it is stored. Anything can be in it. */
export interface Saved {
  readonly layout?: Readonly<Record<string, Values>>;
  readonly person?: Readonly<Record<string, Values>>;
}

/** Somebody outside of the modules who hears of a `set`. */
export interface KeptEvents {
  /**
   * Everything is checked and nothing has changed yet, and no listener has heard of it. `counted`: what `now` has for the
   * keys that get a value in this home.
   */
  changing(home: Home, module: string, counted: Values): void;
  /** `saved` is another one. The listeners of that module have been told, unless this `set` came out of one of them. */
  changed(): void;
}

const NONE: Values = Object.freeze({});

/** What is no object where one has to be counts as empty. `name` comes from a file, so it can be "constructor". */
export function partOf(values: unknown, name: string): Values {
  const part = isObject(values) && Object.hasOwn(values, name) ? (values as Values)[name] : undefined;
  return isObject(part) && !Array.isArray(part) ? (part as Values) : NONE;
}

/** `values` with `changes`, in the order that it has. `undefined` takes one out. */
const changed = (values: Values, changes: Values): Values =>
  Object.freeze(
    Object.fromEntries(Object.entries({ ...values, ...changes }).filter(([, value]) => value !== undefined)),
  );

const orNone = (values: Values) => (Object.keys(values).length ? values : undefined);

/**
 * What a trader has set in one chart. It lives here and not in the modules: it is there before one has loaded and after
 * one has failed.
 */
export class KeptSettings {
  private readonly attached = new Map<string, AttachedSettings>();
  private fixed: readonly string[] = [];
  private timesReplaced = 0;
  private readonly reported = new Set<string>(); // of `fixed`, the names that there are not

  /** `all`: plain JSON that nobody else can change. */
  constructor(
    private all: Saved = NONE,
    private readonly events?: KeptEvents,
  ) {}

  /** The same frozen object until something changes. */
  get saved(): Saved {
    return this.all;
  }

  /** How often `replace` was called. */
  get opened(): number {
    return this.timesReplaced;
  }

  /** Of a module in one home: {} for nothing, and for what is no object. */
  of(home: Home, module: string): Values {
    return partOf(partOf(this.all, home), module);
  }

  /**
   * All at once. No module has heard of it when this returns. What it returns tells all of them, also when the
   * values are the same: an undo of before does not count any more.
   */
  replace(saved: Saved): () => void {
    this.all = saved;
    this.timesReplaced++;
    return () => {
      // First all of them have the new values, then the first one runs code of the page.
      const tells = [...this.attached.values()].map((settings) => settings.refreshed());
      for (const tell of tells) {
        tell();
      }
    };
  }

  /** The module has heard of what it has `put`. */
  told(): void {
    this.events?.changed();
  }

  /** `undefined` takes a value out. What nobody asks about stays where it is. `now`: what counts in the module. */
  put(home: Home, module: string, changes: Values, now: Values = NONE): void {
    const before = this.of(home, module);
    const values = changed(before, changes);
    if (sameJson(before, values)) {
      return;
    }
    const added = Object.keys(changes).filter((key) => changes[key] !== undefined);
    this.events?.changing(home, module, Object.fromEntries(added.map((key) => [key, now[key]])));
    const modules = changed(partOf(this.all, home), { [module]: orNone(values) });
    this.all = changed({ ...this.all }, { [home]: orNone(modules) });
  }

  /**
   * 'volume.height'. Tells only the modules whose values or fixed names are others then. What is stored stays. A wrong name goes to the
   * `report` that its module gave to `open`.
   */
  setFixed(names: readonly string[]): void {
    // Compared by content: a page of React writes it inline, and each render would report the same typo.
    if (same(names, this.fixed)) {
      return;
    }
    this.fixed = [...names];
    this.reported.clear();
    for (const settings of [...this.attached.values()]) {
      settings.refresh();
    }
  }

  isFixed(module: string, key: string): boolean {
    return this.fixed.includes(`${module}.${key}`);
  }

  /** The keys of a module that are fixed and that it does not have. Each one once. */
  unknownFixed(module: string, parts: object): string[] {
    const own = this.fixed.filter((name) => name.startsWith(`${module}.`) && !this.reported.has(name));
    const wrong = own.filter((name) => !Object.hasOwn(parts, name.slice(module.length + 1)));
    for (const name of wrong) {
      this.reported.add(name);
    }
    return wrong;
  }

  /**
   * Throws for a wrong table, and when another module with this name has one. Without a table, or with an empty one, it
   * takes no name. `report` gets each stored value that does not fit, once.
   */
  open(module: string, table: unknown, report: (error: Error) => void): AttachedSettings {
    const parts = partsOf(table);
    const settings = new AttachedSettings(module, parts, this, report);
    if (!orNone(parts)) {
      settings.refresh();
      return settings;
    }
    if (this.attached.has(module)) {
      throw new Error('another module with this name has settings too');
    }
    this.attached.set(module, settings);
    settings.refresh();
    return settings;
  }

  /** Frees the name, if it is the one of `settings`. From then on `set` and `setDefaults` of it do nothing. */
  close(settings: AttachedSettings): void {
    settings.close();
    for (const [name, each] of this.attached) {
      if (each === settings) {
        this.attached.delete(name);
      }
    }
  }
}
