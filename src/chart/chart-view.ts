import type { ReloadingLoader } from '../data/switching-loader.ts';
import { dark } from '../default-theme.ts';
import { KeptSettings } from '../host/kept-settings.ts';
import { ModuleHost } from '../host/module-host.ts';
import type { Links } from '../link-rules.ts';
import type { ModuleApis, ReadyApis, SavedChart } from '../module-apis.ts';
import type { ModuleEntry } from '../module-types.ts';
import type { Places } from '../place-rules.ts';
import { resolveTheme, STALE_CSS, type Palette } from '../render/theme.ts';
import { formatValue } from '../scale/price-labels.ts';
import { translate } from '../text.ts';
import type { Bar, Chart, ChartError, ChartOptions, ChartState } from '../types.ts';
import { ChartController } from './chart-controller.ts';
import type { ChartDependencies } from './chart-dependencies.ts';
import { createChartDom, type ChartDom } from './chart-dom.ts';
import { ChartPicture } from './chart-picture.ts';
import { chartState, ENGLISH, shownWith } from './chart-state.ts';
import { checkTheme } from './check-theme.ts';
import { canScale, configGroups, givenLook, resolveLook } from './config.ts';
import { checkAround } from './element.ts';
import { attachFocusRing } from './focus-ring.ts';
import { coloredTheme, layered, pageOptions, type PageOptions } from './layers.ts';
import { MainSymbol } from './main-symbol.ts';
import { ModuleInput } from './module-input.ts';
import { newPlaces } from './new-places.ts';
import { Others } from './others.ts';
import type { PointerInput } from './pointer-input.ts';
import { priceFormat } from './price-format.ts';
import { ErrorReporter } from './report-error.ts';
import { runAll } from './run-all.ts';
import { SaveReports } from './save-reports.ts';
import { readSaved } from './saved-text.ts';
import { applyChanges, settingsOf, type Settings } from './settings.ts';
import { same, StateStore } from './state-store.ts';
import { SymbolScope } from './symbol-scope.ts';
import { ViewState } from './view-state.ts';
import { wholeOf } from './whole.ts';
import { ZoomRest } from './zoom-rest.ts';

/** Options that need another frame and nothing else. */
const REPAINTS: ReadonlySet<keyof ChartOptions> = new Set(['timezone', ...configGroups]);

/** Connects the options, the loader, the modules, the input and the picture of one chart. */
export class ChartView implements Chart<ModuleEntry> {
  private page: Settings; // what the page has asked for
  private options: Settings; // what is drawn: with what modules have set over it
  private given: ReturnType<typeof givenLook>; // what of the look the page has set, not a theme
  private readonly dependencies: ChartDependencies;
  private readonly loader: ReloadingLoader;
  private readonly main: MainSymbol;
  private readonly others: Others;
  private readonly dom: ChartDom;
  private readonly viewState: ViewState;
  private readonly zoom: ZoomRest;
  private readonly controls: ChartController;
  private readonly pointing: ModuleInput;
  private readonly picture: ChartPicture;
  private readonly host: ModuleHost;
  private readonly saves: SaveReports;
  private readonly reporter: ErrorReporter;
  private readonly store: StateStore;
  private readonly pageStore: StateStore<PageOptions>; // `page` for the modules
  private readonly scope: SymbolScope;
  private readonly unsubscribeRestore: () => void;
  private readonly detachRing: () => void;
  private input: PointerInput;
  private unwatch: (() => void) | undefined;

  // What the picture has. The modules may already have set something else, until all changes of a call are done.
  private base: Palette; // without the colors of the trader
  private palette: Palette;
  private language = ENGLISH;
  private chosen = shownWith(); // for the next frame
  private telling = false; // the modules hear of `page`, and what they answer counts after the last one
  private places: Places | null = null; // from the first call of a module on
  private links: Links | null = null; // as `places`
  private destroyed = false;

  constructor(container: HTMLElement, options: ChartOptions, dependencies: ChartDependencies) {
    const { renderer, frames, now } = dependencies;
    this.dependencies = dependencies;
    this.options = this.page = settingsOf(options);
    this.given = givenLook(options);
    this.viewState = new ViewState(this.options.view, options.barWidth);
    this.zoom = new ZoomRest(
      dependencies.clock,
      () => this.viewState.shown.barWidth,
      () => this.publish(),
    );
    this.dom = createChartDom(container, () => this.picture.drawNow());
    this.palette = this.base = resolveTheme(dark);
    this.dom.applyTheme(this.palette);
    this.dom.applyLanguage(ENGLISH);
    this.reporter = new ErrorReporter(() => this.options.onError);
    this.loader = dependencies.createLoader(options.datafeed, {
      onBars: (...change) => this.onBars(...change),
      onState: (state) => this.main.told(state),
      onReplace: (before) => {
        this.viewState.replace(before, this.loader.bars, this.picture.layout?.width ?? 0);
        this.main.replaced();
      },
      oldestNeeded: () => this.picture.oldestNeeded(),
      onError: (error) => this.reporter.report(error),
    });
    this.others = new Others({
      main: () => this.options,
      state: () => this.main.state,
      language: () => this.language,
      staleColor: STALE_CSS,
      createLoader: dependencies.createLoader,
      changed: (owner) => this.picture.otherChanged(owner.layers()),
      fitPrices: () => this.viewState.fitPrices(),
      report: (error) => this.reporter.report(error),
    });
    this.picture = new ChartPicture({
      dom: this.dom,
      renderer,
      frames,
      now,
      viewState: this.viewState,
      loader: this.loader,
      others: this.others,
      places: () => this.places,
      scenery: () => ({
        options: this.options,
        page: this.page,
        state: this.main.state,
        palette: this.palette,
        language: this.language,
        // What is dragged has a price of its own, and two of them would stand on the axis.
        crosshair: this.pointing.hits.holds ? null : this.controls.crosshair,
        cross: (frame, held = this.pointing.taken.gesture?.crossOn(frame)) =>
          held === undefined ? this.links?.crossOn(frame) : held, // null is an answer
        panes: this.host.panes,
        scale: this.host.scale,
        messages: this.host,
      }),
      remove: (failure) => this.host.fail(failure),
      report: (error) => this.reporter.report(error),
      shownChanged: () => this.publish(),
      rendered: (crosshair) => {
        this.pointing.list.refresh();
        this.links?.drawn(crosshair);
      },
    });
    this.pointing = new ModuleInput({
      // Without a size the last one is still there, but nobody sees it.
      drawn: () => (this.dom.root.clientWidth && this.dom.root.clientHeight ? this.picture.drawn : null),
      isClosed: () => !this.options.input || this.destroyed,
      hold: (held) => {
        this.viewState.held = held;
        // The scale may have to follow the bars again.
        if (!held) {
          this.picture.invalidate();
        }
      },
      repaint: () => this.picture.repaint(),
      panes: () => this.host.panes,
      orderOf: (module) => this.host.orderOf(module),
      elementsChanged: () => {
        this.showElements();
        this.picture.invalidate();
      },
      inputChanged: () => {
        this.input.refresh();
        this.picture.setInert(this.pointing.taken.gesture !== null);
        this.picture.repaint();
      },
      removeCrosshair: () => this.controls.setCrosshair(null),
      text: (english) => translate(this.language, english),
      focus: () => this.dom.root.focus({ preventScroll: true }),
      dom: this.dom,
      after: dependencies.clock.after,
    });
    this.controls = new ChartController({
      viewState: this.viewState,
      selection: this.pointing.selection,
      data: this.loader,
      layout: () => this.picture.layout,
      invalidate: () => this.viewChanged(),
      repaint: () => this.picture.repaint(),
      showsCrosshair: () => this.options.crosshair !== false,
      hasPriceAxis: () => this.options.priceAxis !== false,
      hasOwnFormat: () => !!this.options.priceAxis && !!this.options.priceAxis.format,
    });
    this.scope = new SymbolScope(this.options.symbol);
    this.main = new MainSymbol({
      options: () => this.options,
      loader: this.loader,
      others: this.others,
      scope: this.scope,
      picture: this.picture,
      reset: () => {
        this.viewState.reset();
        this.controls.crosshair = null;
      },
      end: (changed) => this.pointing.end(changed, changed === 'symbol'),
      publish: () => this.publish(),
      isDestroyed: () => this.destroyed,
    });
    this.dom.retry.addEventListener('click', () => this.loader.retry());
    this.unsubscribeRestore = renderer.onRestore(() => this.picture.invalidate());
    // The end of the graphics process empties them, and until the next price nothing else would draw.
    for (const { canvas } of [this.dom.base, this.dom.overlay]) {
      canvas.addEventListener('contextrestored', () => this.picture.invalidate());
    }
    // The ring first: it must see a press before the press moves the focus.
    this.detachRing = attachFocusRing(this.dom.root);
    this.input = this.attachInput();
    this.store = new StateStore(this.snapshot());
    this.pageStore = new StateStore(pageOptions(this.page, dark));
    const saved = readSaved(options.saved, (error) => this.report(error));
    this.saves = new SaveReports(
      {
        saved: () => this.saved,
        onSave: () => this.options.onSave,
        failed: (error) => this.report(error),
        untold: (before) => void dependencies.unstored.set(this.saved, before),
      },
      (options.saved && dependencies.unstored.get(options.saved)) ?? saved,
    );
    this.host = this.createModuleHost(new KeptSettings(saved, this.saves));
    this.host.kept.setFixed(options.fixed ?? []);
    this.host.set(options.modules ?? []);
    this.main.start();
    // Only now: what createChart itself does is not a change.
    this.watch(options);
    this.saves.start();
  }

  get state(): ChartState {
    return this.store.current;
  }

  get modules(): ModuleApis<ModuleEntry> {
    return this.host.apis;
  }

  get saved(): SavedChart {
    return this.host.kept.saved;
  }

  open(saved: SavedChart): void {
    if (this.destroyed) {
      return;
    }
    const tell = this.host.kept.replace(readSaved(saved, (error) => this.report(error)));
    this.saves.opened();
    tell();
  }

  ready(): Promise<ReadyApis<ModuleEntry>> {
    return this.host.ready();
  }

  update(changes: Partial<ChartOptions>): void {
    if (this.destroyed) {
      return;
    }
    const { options, changed } = applyChanges(this.page, changes);
    this.given = { ...this.given, ...givenLook(changes) };
    const look = resolveLook(this.given, this.base.theme.defaults);
    const looksDifferent = (Object.keys(look) as (keyof typeof look)[]).some(
      (group) => !same(look[group], this.page[group]),
    );
    if (!changed.size && !looksDifferent) {
      return;
    }
    const could = canScale(this.options);
    this.page = { ...options, ...look };
    this.options = layered(this.page, this.host.over);
    this.configure(changed, could);
    if (changed.has('symbol')) {
      this.main.load('symbol');
    } else if (changed.has('interval')) {
      this.main.load('interval');
    }
    // Its new state also repaints.
    else if (changed.has('datafeed')) {
      this.main.reload();
      this.others.now?.follow();
    } else if (looksDifferent || [...changed].some((key) => REPAINTS.has(key))) {
      this.picture.invalidate();
    } else if (changed.has('onReadout')) {
      this.picture.repaint();
    }
    if (!this.destroyed && (looksDifferent || changed.has('legend') || changed.has('timezone'))) {
      this.modulesChanged();
    }
    if (changed.has('fixed')) {
      this.host.kept.setFixed(this.page.fixed ?? []);
    }
    // After the load, so that a new module finds the new symbol. Not the list from above: the load runs code of the
    // page, which may have changed it again.
    if (changed.has('modules')) {
      this.host.set(this.options.modules ?? []);
    }
    if (changed.has('onSave')) {
      this.saves.changed();
    }
    this.publish();
  }

  applyTheme(element: HTMLElement): () => void {
    return this.destroyed ? () => {} : this.dom.lend(element);
  }

  closeTop(): boolean {
    return !this.destroyed && this.dom.closeTop();
  }

  reload(): void {
    if (this.destroyed) {
      return;
    }
    this.main.reload();
    this.others.now?.reload();
  }

  destroy(): void {
    if (this.destroyed) {
      return;
    }
    // First: the modules, the datafeed and the page run code in here, which must not start anything again.
    this.destroyed = true;
    runAll([
      () => this.unwatch?.(),
      () => this.reporter.close(),
      () => this.places?.end(),
      () => this.pointing.end('destroyed', true),
      () => this.picture.destroy(),
      () => this.input.detach(),
      this.detachRing,
      () => this.loader.destroy(),
      () => this.others.now?.destroy(),
      this.unsubscribeRestore,
      () => this.scope.end(),
      () => this.host.destroy(),
      () => this.saves.close(), // after the modules: one can still set a last value
      () => this.dom.destroy(),
      // Nobody hears of it, but a chart that goes on from this one starts with this zoom.
      () => this.zoom.settle(),
      () => this.store.set({ ...this.store.current, barWidth: this.zoom.barWidth }),
    ]);
  }

  /** For what has a state of its own. Everything else is read again in the next frame. `could`: a trader could scale until now. */
  private configure(changed: ReadonlySet<keyof ChartOptions>, could: boolean): void {
    const { view, input } = this.options;
    if (changed.has('view')) {
      this.viewState.configure(view);
      this.zoom.settle();
    }
    if (changed.has('priceAxis')) {
      this.picture.formatChanged();
    }
    // Nobody could reset it any more, and the price would leave the picture. One that the page fixes later stays.
    if (could && !canScale(this.options)) {
      this.viewState.manualRange = null;
    }
    if (changed.has('input')) {
      this.pointing.end('input', !input);
      if (this.destroyed) {
        return; // by a module that has heard of it
      }
      this.input.detach();
      this.input = this.attachInput();
    } else if (changed.has('crosshair')) {
      this.input.refresh();
    }
  }

  private attachInput(): PointerInput {
    return this.dependencies.attachInput(this.dom.root, this.controls, this.options.input, this.pointing);
  }

  /** What still fails while the chart is destroyed: the page hears of nothing any more. */
  private report(error: ChartError): void {
    if (this.destroyed) {
      console.error(error);
    } else {
      this.reporter.report(error);
    }
  }

  private createModuleHost(kept: KeptSettings): ModuleHost {
    const checkElement = checkAround(this.dom.root);
    return new ModuleHost(
      {
        state: this.store,
        page: this.pageStore,
        update: (changes) => this.update(changes),
        scope: () => this.scope.current,
        // From the loader, as on the axes: during a swap the state has the old symbol until the new bars are drawn.
        formatPrice: (price) =>
          priceFormat(this.options, this.loader.symbol?.tickSize, this.host.language?.locale)(price),
        formatFailed: (failure) => this.picture.formatFailed(failure),
        formatValue: (value) => formatValue(value, this.loader.symbol?.tickSize, this.host.language?.locale),
        watchReadout: (listener) => {
          const unwatch = this.picture.readouts.watch(listener);
          // It is only worked out for somebody.
          this.picture.repaint();
          return unwatch;
        },
        redraw: () => this.picture.invalidate(),
        show: (rules, place, module) => {
          if (!this.destroyed) {
            this.places ??= newPlaces(rules, () => this.options, {
              viewState: this.viewState,
              redraw: () => this.viewChanged(),
            });
          }
          return this.destroyed ? Promise.resolve(false) : this.places!.ask(place, module);
        },
        whole: wholeOf(this.dependencies.reports, this, this.saves),
        link: (rules, module) =>
          (this.links ??= rules.create({ dom: this.dom, own: this.controls, picture: this.picture, checkElement })).of(
            module,
          ),
        inside: (take) =>
          take({
            dom: this.dom,
            viewState: this.viewState,
            loader: this.loader,
            picture: this.picture,
            controls: this.controls,
          }),
        focus: () => this.dom.root.focus({ preventScroll: true }),
        takeSelection: (lost) => this.pointing.selection.take(lost),
        addKeys: (listener) => this.pointing.keys.add(listener),
        addMenu: (part, module) => this.pointing.addMenu(part, module, this.controls),
        takeInput: (rules, module) => this.pointing.taken.take(rules, module),
        loadSymbol: (...asked) => this.others.load(...asked),
        otherLayer: (...given) => this.others.layer(...given),
        datafeed: () => this.options.datafeed,
        modulesChanged: () => this.modulesChanged(),
        report: (error) => this.report(error),
        checkTheme,
        checkElement,
      },
      kept,
    );
  }

  private modulesChanged(): void {
    if (this.telling) {
      return this.tellPage();
    }
    // First: a module answers a new theme with the colors for it, and no state and no frame may have only one of the two.
    this.telling = true;
    this.tellPage();
    this.telling = false;
    if (this.destroyed) {
      return; // by one of them
    }
    this.applyLook();
    this.dom.around.set(this.host.elements);
    this.showElements();
    this.picture.invalidate();
    const { held } = this.viewState;
    // The logarithm in it has failed, and the next frame has another scale under the pointer.
    if (held && !held.axis.works) {
      this.pointing.end('picture');
    }
    this.publish();
  }

  /** Those of the modules, and the list. */
  private showElements(): void {
    this.picture.setElements(this.pointing.list.withList(this.host.panes));
  }

  /** In a call from a listener the store tells the others after it, and stops modules that never agree. */
  private tellPage(): void {
    const { theme = dark } = this.host;
    // An equal one that is listed again changes nothing, and the state keeps the old object too.
    if (!same(theme, this.base.theme)) {
      this.base = resolveTheme(theme);
      this.page = { ...this.page, ...resolveLook(this.given, theme.defaults) };
    }
    this.pageStore.set(pageOptions(this.page, this.base.theme));
  }

  private applyLook(): void {
    const { over, language = ENGLISH } = this.host;
    this.options = layered(this.page, over);
    const theme = coloredTheme(this.base.theme, over, this.base.controls.destructive);
    if (!same(theme, this.palette.theme)) {
      this.palette = theme === this.base.theme ? this.base : resolveTheme(theme);
      this.dom.applyTheme(this.palette);
    }
    if (!same(language, this.language)) {
      this.language = language;
      this.dom.applyLanguage(language);
      this.picture.showState();
    }
    this.chosen = shownWith(this.host.type, this.others.scale(this.host.scale, this.host.panes));
  }

  /** `known` is what the page has asked for. */
  private watch(known: Pick<ChartOptions, 'symbol' | 'interval'>): void {
    const listen = (now: boolean) => {
      const tell = () => this.destroyed || this.options.onChange?.(this.store.current);
      if (!this.destroyed) {
        this.unwatch = this.store.watch(() => this.dependencies.reports.tell(this, tell), now);
      }
    };
    const { symbol, interval } = this.options;
    if (symbol === known.symbol && interval === known.interval) {
      return listen(false);
    }
    // A module has changed it already. The page learns that once createChart has returned.
    queueMicrotask(() => listen(true));
  }

  private onBars(appended: number, from?: number, before?: readonly Bar[]): void {
    if (before) {
      this.viewState.replace(before, this.loader.bars, this.picture.layout?.width ?? 0);
    } else {
      this.viewState.append(appended);
    }
    this.picture.barsChanged(from);
    this.publish();
  }

  private viewChanged(): void {
    this.picture.invalidate();
    this.zoom.look();
  }

  private snapshot(): ChartState {
    // Before the first frame of a symbol there is only what was chosen.
    const shown = this.picture.shown ?? this.chosen;
    return chartState(
      this.options,
      this.main.state,
      this.loader.symbol,
      this.palette.theme,
      this.language,
      shown,
      this.zoom.barWidth,
    );
  }

  private publish(): void {
    // What belongs to the old symbol ends before anybody hears of the new one.
    if (this.destroyed || this.main.clearing || this.scope.changing) {
      return;
    }
    // The page hears of it after all modules.
    this.dependencies.reports.hold(() => this.store.set(this.snapshot()));
  }
}
