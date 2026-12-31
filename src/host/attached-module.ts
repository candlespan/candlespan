import type { PageOptions } from '../chart/layers.ts';
import { layersOf, type PaneSource } from '../chart/panes.ts';
import { FormatFailure } from '../chart/price-format.ts';
import type { StateStore } from '../chart/state-store.ts';
import type { HostedWhole } from '../chart/whole.ts';
import type { InsideChart } from '../inside-rules.ts';
import type { LinkOwner, OwnLinkRules } from '../link-rules.ts';
import type { PartOwner } from '../menu-rules.ts';
import type {
  AnyModule,
  ChartLink,
  ChartType,
  InputRules,
  Layer,
  MenuPart,
  MenuRules,
  ModuleChart,
  OptionsOver,
  OtherPrices,
  OtherSymbol,
  Owner,
  TakenInput,
} from '../module-types.ts';
import type { LayerOwner, OtherRules, SymbolOwner } from '../other-rules.ts';
import type { OwnPlaceRules, ShownPlace } from '../place-rules.ts';
import { isThrown } from '../reason-of.ts';
import type { ChosenScale } from '../scale/scale-in-use.ts';
import type { ChartError, Datafeed, Interval, Language, Readout, Theme } from '../types.ts';
import { guardApi } from './guard-api.ts';
import { guardLayer, type LayerCalls } from './guard-layer.ts';
import type { AttachedSettings } from './attached-settings.ts';
import type { KeptSettings } from './kept-settings.ts';
import { createModuleChart } from './module-chart.ts';

/** The chart around the modules. */
export interface HostedChart {
  readonly state: Pick<StateStore, 'current' | 'watch'>;
  /** What the page has for `setOptions`. */
  readonly page: Pick<StateStore<PageOptions>, 'current' | 'watch'>;
  update(changes: { symbol?: string; interval?: Interval }): void;
  scope(): Owner;
  formatPrice(value: number): string;
  /** Outside of a frame: the module got the usual text in its place. */
  formatFailed(failure: FormatFailure): void;
  /** As on the axis of a pane that has no format of its own. */
  formatValue(value: number): string;
  watchReadout(listener: (readout: Readout | null) => void): () => void;
  redraw(): void;
  /** See `ModuleChart`. */
  show(rules: OwnPlaceRules, place: ShownPlace, module: { readonly left: boolean }): Promise<boolean>;
  readonly whole: HostedWhole;
  link(rules: OwnLinkRules, module: LinkOwner): ChartLink;
  /** See `lookInside`. */
  inside(take: (chart: InsideChart) => void): void;
  focus(): void;
  /** See `ModuleChart`. */
  takeSelection(lost: () => void): () => void;
  addKeys(listener: (event: KeyboardEvent) => boolean): () => void;
  addMenu(part: MenuPart | MenuRules, module: PartOwner): () => void;
  takeInput(rules: InputRules, module: AttachedModule): TakenInput;
  loadSymbol(rules: OtherRules, owner: SymbolOwner, symbol: string, datafeed?: Datafeed): OtherSymbol;
  otherLayer(layer: Layer, prices: OtherPrices, owner: LayerOwner): Layer;
  datafeed(): Datafeed;
  /** Panes, layers, elements, messages, the theme, the language, the type, the scale or what is over the options are different now. */
  modulesChanged(): void;
  report(error: ChartError): void;
  /** Throws for one that cannot be painted. */
  checkTheme(theme: Theme): void;
  /** Throws for one that has the chart in it. */
  checkElement(element: HTMLElement): void;
}

/** The list that a module is in. */
export interface ModuleList {
  readonly kept: KeptSettings;
  language(): Language | undefined;
  changed(): void;
  report(module: string, cause: unknown): void;
  fail(failure: ModuleFailure): void;
  /** Calls it now, and when another one with fields comes or goes. */
  watchTables(listener: (modules: readonly AttachedModule[]) => void): () => void;
}

/** A function of a module threw. `cause` is what it threw. */
export class ModuleFailure extends Error {
  override readonly name = 'ModuleFailure';
  readonly module: AttachedModule;

  constructor(module: AttachedModule, cause: unknown) {
    super(`Module "${module.name}" failed`, { cause });
    this.module = module;
  }
}

/** Not `instanceof`: zone.js replaces the global Promise, but async functions still return the native one. */
const isPromise = (value: unknown): value is PromiseLike<unknown> =>
  typeof (value as Partial<PromiseLike<unknown>> | null | undefined)?.then === 'function';

/** An element of a module, and where it wants to be. */
export interface Placed {
  readonly place: Parameters<ModuleChart['addElement']>[0];
  readonly element: HTMLElement;
}

/** Around the chart: in the row above it, at the end of that or in the dock, left and right of it, over it, and in elements of the page. */
export interface Elements {
  readonly top: readonly HTMLElement[];
  readonly end: readonly HTMLElement[];
  readonly left: readonly HTMLElement[];
  readonly side: readonly HTMLElement[];
  readonly over: readonly HTMLElement[];
  readonly inPage: ReadonlyMap<HTMLElement, readonly HTMLElement[]>;
}

/** What one module added to one chart, and every call of its functions. */
export class AttachedModule implements LayerCalls, LayerOwner {
  readonly name: string;
  title: string; // for messages on the chart
  // These lists are replaced and never changed: a frame goes on with the ones it has read.
  panes: readonly PaneSource[] = []; // the main one first
  elements: readonly Placed[] = [];
  theme: Theme | undefined;
  language: Language | undefined;
  type: ChartType | null = null;
  scale: ChosenScale | undefined;
  over: OptionsOver | null = null;
  notice = ''; // empty for none
  api: unknown; // for the page, undefined if there is none
  settings!: AttachedSettings; // from before its `attach` on

  readonly open = new Set<(reason: string) => void>();
  readonly unwatch: (() => void)[] = []; // called when it leaves
  left = false; // no list has it any more
  cleaning = false; // while its cancels and its cleanup run, which may still use a part of the chart
  inFrame = false; // while a frame calls it, which a failure has to stop
  private readonly guarded = new WeakMap<Layer, Layer>();
  private readonly module: AnyModule;
  private readonly chart: HostedChart;
  private readonly list: ModuleList;
  private cleanup: (() => void) | undefined;
  private attaching = false;

  constructor(module: AnyModule, chart: HostedChart, list: ModuleList) {
    this.name = module.name;
    this.title = this.name;
    this.module = module;
    this.chart = chart;
    this.list = list;
  }

  /** Returns what the module threw. */
  attach(): ModuleFailure | undefined {
    this.attaching = true;
    const failure = this.attempt(() => {
      const { list, module, name } = this;
      this.title = String(module.title || name);
      this.settings = list.kept.open(name, module.settings, (error) => list.report(name, error));
      // A `read` in its table can have changed the list.
      if (this.left) {
        return;
      }
      const result = module.attach(createModuleChart(this, this.chart, this.list));
      if (typeof result === 'function') {
        this.cleanup = result;
      } else if (result) {
        this.refusePromise(result);
        this.cleanup = () => result.cleanup?.();
        this.api = guardApi(result.api, () => this.left);
      }
    });
    this.attaching = false;
    if (!this.left) {
      return failure;
    }
    // It has failed or left the list before attach returned its cleanup.
    const second = failure ?? this.clean();
    this.endSettings();
    return second;
  }

  /** Untyped code can have an async `attach`. Its API and cleanup would come too late, and nobody would hear it fail. */
  private refusePromise(result: object): void {
    if (!isPromise(result)) {
      return;
    }
    const log = (cause: unknown) => console.error(`candlespan: attach of module "${this.name}" failed later`, cause);
    Promise.resolve(result).catch(log);
    throw new TypeError('attach cannot be async. To load something first, list a function that loads the module');
  }

  /** Called once, when no list has the module any more. Returns the first failure of its cancels and its cleanup. */
  detach(): ModuleFailure | undefined {
    this.left = true;
    this.panes = [];
    this.type = null;
    for (const unwatch of this.unwatch.splice(0)) {
      unwatch();
    }
    const failure = this.clean();
    this.endSettings();
    return failure;
  }

  /** After the cleanup, which may still store what is being typed. */
  private endSettings(): void {
    if (this.settings && !this.attaching) {
      this.list.kept.close(this.settings);
    }
  }

  private clean(): ModuleFailure | undefined {
    this.cleaning = true;
    const ends = [...this.open].map((cancel) => () => cancel('module'));
    const [first, ...more] = [...ends, () => this.cleanup?.()].flatMap((end) => this.attempt(end) ?? []);
    this.cleaning = false;
    for (const failure of more) {
      this.list.fail(failure); // only logged: the module is gone
    }
    return first;
  }

  layers(): readonly Layer[] {
    return [...(this.type ? [this.type.layer] : []), ...this.panes.flatMap(layersOf)];
  }

  has(layer: Layer): boolean {
    return layer === this.type?.layer || this.panes.some(({ layers }) => layers.includes(layer));
  }

  /** The same one for a layer that was taken off and is put on again: its row keeps its elements, and the focus. */
  guardedOf(layer: Layer): Layer {
    const known = this.guarded.get(layer);
    if (known && !this.has(known)) {
      return known;
    }
    const { other } = layer;
    const guarded = guardLayer(other ? this.chart.otherLayer(layer, other, this) : layer, this);
    this.guarded.set(layer, guarded);
    return guarded;
  }

  /** For what the drawing code calls: it has to stop, so it gets the failure. That can also be one of the page. */
  guard<T>(run: () => T): T {
    try {
      return this.call(run, true);
    } catch (cause) {
      throw isThrown(cause, FormatFailure) ? cause : new ModuleFailure(this, cause);
    }
  }

  /** For what the host or the page calls. Returns whether it went well. */
  run(run: () => void): boolean {
    const failure = this.attempt(run);
    if (failure) {
      this.list.fail(failure);
    }
    return !failure;
  }

  private attempt(run: () => void): ModuleFailure | undefined {
    try {
      this.call(run, false);
    } catch (cause) {
      return new ModuleFailure(this, cause);
    }
  }

  /** A layer can change the chart, which calls a watcher in the middle of a frame. */
  private call<T>(run: () => T, inFrame: boolean): T {
    const before = this.inFrame;
    this.inFrame = inFrame;
    try {
      const result = run();
      if (isPromise(result)) {
        this.follow(result);
      }
      return result;
    } finally {
      this.inFrame = before;
    }
  }

  /** An async function fails after it has returned. */
  private follow(result: PromiseLike<unknown>): void {
    Promise.resolve(result).catch((cause: unknown) => {
      // From its part before the first `await`, which still runs in the frame.
      if (isThrown(cause, FormatFailure)) {
        this.chart.formatFailed(cause);
      } else {
        this.list.fail(new ModuleFailure(this, cause));
      }
    });
  }
}
