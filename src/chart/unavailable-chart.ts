import { dark } from '../default-theme.ts';
import { KeptSettings } from '../host/kept-settings.ts';
import { ModuleHost } from '../host/module-host.ts';
import type { Links } from '../link-rules.ts';
import type { SavedChart } from '../module-apis.ts';
import type { ModuleEntry } from '../module-types.ts';
import { resolveTheme } from '../render/theme.ts';
import { formatPrice, formatValue } from '../scale/price-labels.ts';
import type { Chart, ChartError, ChartOptions } from '../types.ts';
import { createChartDom } from './chart-dom.ts';
import { checkTheme } from './check-theme.ts';
import { chartState, ENGLISH, shownWith } from './chart-state.ts';
import { pageOptions } from './layers.ts';
import { LegendRows } from './legend-rows.ts';
import { legendLook, showMessage } from './legend.ts';
import { messageRows } from './module-messages.ts';
import type { PageReports } from './page-reports.ts';
import { ErrorReporter } from './report-error.ts';
import { runAll } from './run-all.ts';
import { readSaved } from './saved-text.ts';
import { applyChanges, settingsOf } from './settings.ts';
import { StateStore } from './state-store.ts';
import { SymbolScope } from './symbol-scope.ts';
import { TakenInputs } from './taken-inputs.ts';
import { startingBarWidth } from './view-state.ts';
import { wholeOf } from './whole.ts';

/**
 * Stands in for a chart that cannot draw: it shows why and requests nothing. Its options are checked and in its state as
 * in any other chart. Of the modules it shows only the theme, the language and what they say, and what they want to
 * change is ignored. What a trader has set comes back as it was given, and `onSave` is never called.
 */
export function unavailableChart(
  container: HTMLElement,
  options: ChartOptions,
  error: ChartError,
  reports: PageReports,
): Chart<ModuleEntry> {
  let settings = settingsOf(options);
  let barWidth = startingBarWidth(options.barWidth, settings.view);
  let destroyed = false;
  const reporter = new ErrorReporter(() => settings.onError);
  reporter.report(error);
  const read = (saved: unknown) => readSaved(saved, (error) => reporter.report(error));
  let saved = read(options.saved);
  const dom = createChartDom(container, () => showRows());
  dom.stale.style.display = 'none'; // there are no prices, and an empty mark would take room in front of the messages
  const rows = new LegendRows(dom);
  const scope = new SymbolScope(settings.symbol);
  const stateWith = (theme = dark, language = ENGLISH, shown = shownWith()) =>
    chartState(settings, { kind: 'failed', message: error.message }, null, theme, language, shown, barWidth);
  const store = new StateStore(stateWith());
  const page = new StateStore(pageOptions(settings, dark));
  const show = () => {
    page.set(pageOptions(settings, modules.theme ?? dark));
    if (scope.changing) return; // `update` shows it after that
    // The page hears of it after all modules.
    reports.hold(() => store.set(stateWith(modules.theme, modules.language, shownWith(modules.type, modules.scale))));
    const { symbol, interval, theme, language, message } = store.current;
    dom.root.setAttribute('aria-label', `${symbol}, ${interval}`);
    dom.applyTheme(resolveTheme(theme));
    dom.applyLanguage(language);
    showMessage(dom, message!, false);
    showRows();
  };
  const showRows = () => {
    const { theme, language } = store.current;
    const { width, height } = dom.size;
    const look = legendLook(settings, resolveTheme(theme), { width, height, axisWidth: 0 });
    rows.show({ messages: messageRows(modules, language), picture: [] }, [{ top: 0, height, rows: [] }], look, {
      theme,
      noteLine: '',
      language,
    });
  };
  // Whoever takes the input hears at once that nobody can use it.
  let links: Links | null = null;
  const nothing = {
    root: dom.root,
    beside: () => [],
    frame: () => null,
    at: () => null,
    hold() {},
    repaint() {},
    escape() {},
  };
  const taken = new TakenInputs({
    input: nothing,
    isClosed: () => true,
    clear() {},
    changed() {},
    after: () => () => {},
  });
  /** Nobody can change them here, and a module that keeps them reads them all the same. */
  const settingsKept = {
    get saved() {
      return saved;
    },
    open(text: SavedChart) {
      if (destroyed) return;
      saved = read(text);
      modules.kept.replace(saved)();
    },
  };
  const modules = new ModuleHost(
    {
      state: store,
      page,
      update() {},
      scope: () => scope.current,
      formatPrice: (price) => formatPrice(price, undefined, modules.language?.locale),
      formatFailed() {},
      formatValue: (value) => formatValue(value, undefined, modules.language?.locale),
      watchReadout(listener) {
        listener(null);
        return () => {};
      },
      redraw() {},
      whole: wholeOf(reports, settingsKept, { keep: () => () => {}, isNew: undefined }),
      inside() {},
      link: (rules, module) =>
        (links ??= rules.create({
          dom,
          own: { crosshair: null, showsCrosshair: () => false },
          picture: { repaint() {} },
          checkElement() {},
        })).of(module),
      show: async () => false,
      focus: () => dom.root.focus({ preventScroll: true }),
      takeSelection: () => () => {},
      addKeys: () => () => {},
      addMenu: () => () => {},
      takeInput: (rules, module) => taken.take(rules, module),
      loadSymbol: (rules) => rules.none,
      otherLayer: (layer) => layer,
      datafeed: () => settings.datafeed,
      modulesChanged: show,
      report: (error) => reporter.report(error),
      checkTheme,
      checkElement() {},
    },
    new KeptSettings(saved),
  );
  show();
  modules.kept.setFixed(options.fixed ?? []);
  modules.set(options.modules ?? []);
  // Only now: what createChart itself does is not a change.
  const tell = () => destroyed || settings.onChange?.(store.current);
  store.watch(() => reports.tell(store, tell));
  return {
    get state() {
      return store.current;
    },
    modules: modules.apis,
    get saved() {
      return saved;
    },
    open: settingsKept.open,
    ready: () => modules.ready(),
    update(changes) {
      if (destroyed) return;
      const { options, changed } = applyChanges(settings, changes);
      settings = options;
      if (changed.has('view')) barWidth = startingBarWidth(undefined, settings.view);
      reports.hold(() => {
        scope.follow(settings.symbol);
        show();
        // After that, and with the newest list, as in any other chart.
        if (changed.has('fixed')) modules.kept.setFixed(settings.fixed ?? []);
        if (changed.has('modules')) modules.set(settings.modules ?? []);
      });
    },
    applyTheme: (element) => (destroyed ? () => {} : dom.lend(element)),
    closeTop: () => !destroyed && dom.closeTop(),
    reload() {},
    destroy() {
      destroyed = true;
      runAll([
        () => reporter.close(),
        () => rows.destroy(),
        () => scope.end(),
        () => modules.destroy(),
        () => dom.destroy(),
      ]);
    },
  };
}
