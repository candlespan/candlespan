import type { ModuleMessages } from '../chart/module-messages.ts';
import type { PaneSource } from '../chart/panes.ts';
import type { AnyModule, ChartType, ModuleEntry, OptionsOver } from '../module-types.ts';
import { reasonOf } from '../reason-of.ts';
import { LINEAR, type ChosenScale } from '../scale/scale-in-use.ts';
import { ChartError, type ChartErrorCode, type Language, type Theme } from '../types.ts';
import {
  AttachedModule,
  ModuleFailure,
  type Elements,
  type Placed,
  type HostedChart,
  type ModuleList,
} from './attached-module.ts';
import { checkModules, isModule, loaderOf, titleOf } from './entries.ts';
import { readOnly, readyApis } from './guard-api.ts';
import { KeptSettings } from './kept-settings.ts';

/** An entry of the list. Without a module while its code is loading, and after a failure. */
interface Slot {
  module?: AttachedModule;
}

type Apis = Record<string, unknown>;

/** Errors that the page hears of in one task. What is left comes in the next one. */
const MAX_ERRORS = 20;
/** While so many wait, a `module-error` is dropped: in a hidden tab the next task can be a minute away. */
const MAX_WAITING = 100;

const NO_MODULE =
  "What was loaded is no module. Return the module itself, as in import('./volume.js').then(({ volume }) => volume())";

const moduleError = (message: string, cause: unknown, module?: string, code: ChartErrorCode = 'module-failed') =>
  new ChartError(code, `${message}: ${reasonOf(cause)}`, { cause, module });

const sameItems = (a: readonly unknown[], b: readonly unknown[]) =>
  a.length === b.length && a.every((item, i) => item === b[i]);

/**
 * The modules of one chart. Almost every call in here runs foreign code, which may call anything in here again.
 * So nothing is kept across such a call: what is left to do is read again after each of them.
 */
export class ModuleHost implements ModuleMessages {
  /** The API of every attached module that has one, by its name. */
  private readonly offered: Apis = Object.create(null) as Apis;
  /** The same for the page. Always one object, so that nobody can keep an old one. */
  readonly apis: Readonly<Apis> = new Proxy(this.offered, readOnly);
  private readonly chart: HostedChart;
  private readonly list: ModuleList;
  private entries: readonly ModuleEntry[] = [];
  private readonly slots = new Map<ModuleEntry, Slot>();
  /** Of the entries in the list, the first failure first. The title is for the legend. */
  private readonly failures = new Map<ModuleEntry, { title: string; error: ChartError }>();
  private waiting: { resolve(apis: Apis): void; reject(reason: Error): void }[] = [];
  private destroyed = false;

  private depth = 0; // of batches
  private dirty = false;
  private errors: ChartError[] = [];
  private telling = false;
  private told = 0; // errors in this task

  private withFields: readonly AttachedModule[] = []; // those whose settings a form can show
  private readonly tableWatchers = new Set<(modules: readonly AttachedModule[]) => void>();

  private joined: { from: readonly (readonly PaneSource[])[]; type: ChartType | null; panes: readonly PaneSource[] } = {
    from: [],
    type: null,
    panes: [{ layers: [] }],
  };

  /** `kept`: what the trader has set in this chart, also in modules that are not in the list now. */
  constructor(
    chart: HostedChart,
    readonly kept = new KeptSettings(),
  ) {
    this.chart = chart;
    this.list = {
      kept,
      language: () => this.language,
      changed: () => this.changed(),
      report: (module, cause) => {
        if (this.errors.length >= MAX_WAITING) {
          return;
        }
        this.report(moduleError(`Module "${module}"`, cause, module, 'module-error'));
      },
      fail: (failure) => this.fail(failure),
      watchTables: (listener) => {
        this.tableWatchers.add(listener);
        listener(this.withFields);
        return () => void this.tableWatchers.delete(listener);
      },
    };
  }

  /** Entries that stay are left alone. Throws before anything changes. */
  set(entries: readonly ModuleEntry[]): void {
    if (this.destroyed) {
      return;
    }
    checkModules(entries);
    if (!sameItems(entries, this.entries)) {
      this.replace([...entries]);
    }
  }

  destroy(): void {
    this.destroyed = true;
    this.replace([]);
  }

  /** The APIs once every module of the list is attached, see `readyApis`. */
  ready(): Promise<Apis> {
    return new Promise((resolve, reject) => {
      this.waiting.push({ resolve, reject });
      if (!this.depth) {
        this.answer();
      }
    });
  }

  /** Takes the module out, for a failure that the drawing code has caught. */
  fail({ module, message, cause }: ModuleFailure): void {
    const [entry] = [...this.slots].find(([, slot]) => slot.module === module) ?? [];
    // What follows from an earlier failure must not look like a new one.
    if (!entry) {
      return console.error(`candlespan: ${message} after it was removed`, cause);
    }
    this.batch(() => {
      const error = moduleError(message, cause, module.name);
      this.giveUp(entry, module.title, error);
      const second = this.detach(module);
      this.report(error);
      if (second) {
        console.error(`candlespan: the cleanup of module "${module.name}" threw too`, second.cause);
      }
    });
  }

  /** The main one first. The same array until the list, a pane, a layer or the type changes. */
  get panes(): readonly PaneSource[] {
    const { type } = this;
    const from = this.attached().map((module) => module.panes);
    if (type !== this.joined.type || !sameItems(from, this.joined.from)) {
      const elements = from.flatMap(([first]) => first!.elements ?? []);
      const layers = from.flatMap(([first]) => first!.layers);
      const main = { layers, ...(elements.length && { elements }), ...(type && { type }) };
      this.joined = { from, type, panes: [main, ...from.flatMap(([, ...extra]) => extra)] };
    }
    return this.joined.panes;
  }

  get elements(): Elements {
    const all = this.attached().flatMap(({ elements }) => elements);
    const at = (wanted: Placed['place']) => all.filter(({ place }) => place === wanted).map(({ element }) => element);
    const pages = all.flatMap(({ place }) => (typeof place === 'string' ? [] : place));
    return {
      top: at('top'),
      end: at('end'),
      left: at('left'),
      side: at('side'),
      over: at('over'),
      inPage: new Map(pages.map((page) => [page, at(page)])),
    };
  }

  get theme(): Theme | undefined {
    return this.attached()
      .flatMap((module) => module.theme ?? [])
      .at(-1);
  }

  get language(): Language | undefined {
    return this.attached()
      .flatMap((module) => module.language ?? [])
      .at(-1);
  }

  /** What stands in the place of the candles, null for the candles. */
  get type(): ChartType | null {
    return (
      this.attached()
        .flatMap((module) => module.type ?? [])
        .at(-1) ?? null
    );
  }

  /** What the main price axis should be. The same object until a module sets another one. */
  get scale(): ChosenScale {
    return (
      this.attached()
        .flatMap((module) => module.scale ?? [])
        .at(-1) ?? LINEAR
    );
  }

  /** What lies over the options of the page. */
  get over(): OptionsOver | null {
    return (
      this.attached()
        .flatMap((module) => module.over ?? [])
        .at(-1) ?? null
    );
  }

  get failed(): readonly string[] {
    return this.entries.flatMap((entry) => this.failures.get(entry)?.title ?? []);
  }

  /** Only what has a title of its own: nobody could tell what "module: loading" is about. */
  get loading(): readonly string[] {
    const waiting = this.entries.filter((entry) => !this.failures.has(entry) && !this.slots.get(entry)?.module);
    return waiting.flatMap((entry) => titleOf(entry) || []);
  }

  get notices(): readonly string[] {
    return this.attached().flatMap((module) => module.notice || []);
  }

  /** Of an attached module in the list. */
  orderOf(module: object): number {
    return this.attached().findIndex((each) => each === module);
  }

  private attached(): AttachedModule[] {
    return this.entries.flatMap((entry) => this.slots.get(entry)?.module ?? []);
  }

  private replace(entries: readonly ModuleEntry[]): void {
    this.batch(() => {
      this.entries = entries;
      this.changed();
      for (;;) {
        const gone = [...this.slots.keys()].reverse().find((entry) => !this.entries.includes(entry));
        const missing = this.entries.find((entry) => !this.slots.has(entry));
        if (gone) {
          this.drop(gone);
        } else if (missing) {
          this.start(missing);
        } else {
          return;
        }
      }
    });
  }

  private drop(entry: ModuleEntry): void {
    const { module } = this.slots.get(entry)!;
    this.slots.delete(entry);
    this.failures.delete(entry);
    const failure = module && this.detach(module);
    if (failure) {
      this.report(moduleError(failure.message, failure.cause, failure.module.name));
    }
  }

  private detach(module: AttachedModule): ModuleFailure | undefined {
    if (module.api !== undefined) {
      delete this.offered[module.name];
    }
    return module.detach();
  }

  private start(entry: ModuleEntry): void {
    const slot: Slot = {};
    this.slots.set(entry, slot);
    const load = loaderOf(entry);
    if (load) {
      void this.load(entry, load, slot);
    } else {
      this.attach(entry as AnyModule, slot);
    }
  }

  private async load(entry: ModuleEntry, load: () => Promise<AnyModule>, slot: Slot): Promise<void> {
    const isWanted = () => this.slots.get(entry) === slot;
    let module: AnyModule;
    try {
      module = await load();
      if (!isModule(module)) {
        throw new TypeError(NO_MODULE);
      }
    } catch (cause) {
      if (!isWanted()) {
        return;
      }
      return this.batch(() => {
        const title = titleOf(entry);
        const error = moduleError(`${title ? `The module "${title}"` : 'A module'} could not be loaded`, cause);
        this.giveUp(entry, 'module', error);
        this.report(error);
      });
    }
    if (isWanted()) {
      this.attach(module, slot);
    }
  }

  private attach(module: AnyModule, slot: Slot): void {
    const attached = new AttachedModule(module, this.chart, this.list);
    slot.module = attached;
    this.batch(() => {
      const failure = attached.attach() ?? this.offer(attached);
      if (failure) {
        this.fail(failure);
      }
    });
  }

  /** Gives the API to the page. Returns why that is impossible. */
  private offer(module: AttachedModule): ModuleFailure | undefined {
    const { name, api } = module;
    // It may have left again while it was attached.
    if (api === undefined || !this.attached().includes(module)) {
      return;
    }
    if (name !== 'then' && !(name in this.offered)) {
      return void (this.offered[name] = api);
    }
    // It was not offered. Another one of this name stays when this module leaves.
    module.api = undefined;
    const reason =
      name === 'then'
        ? 'promises give this name a meaning of their own, so a module with an API cannot have it'
        : 'another module with this name has an API too';
    return new ModuleFailure(module, new Error(reason));
  }

  private giveUp(entry: ModuleEntry, title: string, error: ChartError): void {
    this.slots.set(entry, {});
    this.failures.set(entry, { title: titleOf(entry) || title, error });
    this.changed();
  }

  private tellTables(): void {
    const next = this.attached().filter(({ settings }) => settings && Object.keys(settings.fields).length);
    if (sameItems(next, this.withFields)) {
      return;
    }
    this.withFields = next;
    // One of them can change the list again. The others hear only of the newest then.
    for (const tell of [...this.tableWatchers]) {
      if (this.tableWatchers.has(tell)) {
        tell(this.withFields);
      }
    }
  }

  /** Tells everybody who waits for the list how it ended, if it has. */
  private answer(): void {
    const [failure] = this.failures.values();
    const error = this.destroyed ? new DOMException('The chart was destroyed', 'AbortError') : failure?.error;
    if (!error && this.attached().length < this.entries.length) {
      return;
    }
    for (const { resolve, reject } of this.waiting.splice(0)) {
      if (error) {
        reject(error);
      } else {
        resolve(readyApis({ ...this.offered }));
      }
    }
  }

  private changed(): void {
    this.batch(() => (this.dirty = true));
  }

  private report(error: ChartError): void {
    this.batch(() => this.errors.push(error));
  }

  /** The chart hears of everything that `work` does at once, after it, when the list is complete again. */
  private batch(work: () => void): void {
    this.depth++;
    try {
      work();
    } finally {
      this.depth--;
    }
    if (this.depth) {
      return;
    }
    if (this.dirty) {
      this.dirty = false;
      if (!this.destroyed) {
        this.chart.modulesChanged();
      }
    }
    this.tellTables();
    // After the chart has heard of them: a module that fails in there is not ready.
    this.answer();
    this.tellErrors();
  }

  /**
   * One after the other, and not all in one task: the page can answer an error with a new list in which a module fails
   * again, and so on. That must neither fill the stack, where the good modules would fail too, nor block the page.
   */
  private tellErrors(): void {
    if (this.telling) {
      return;
    }
    this.telling = true;
    try {
      while (this.errors.length && this.told < MAX_ERRORS) {
        if (!this.told++) {
          setTimeout(() => this.nextTask());
        }
        const error = this.errors.shift()!;
        if (this.destroyed) {
          console.error(error);
        } else {
          this.chart.report(error);
        }
      }
    } finally {
      this.telling = false;
    }
  }

  private nextTask(): void {
    this.told = 0;
    this.tellErrors();
  }
}
