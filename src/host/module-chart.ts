import { isAxis, type PaneElement, type PaneSource } from '../chart/panes.ts';
import { FormatFailure } from '../chart/price-format.ts';
import { checkRequired } from '../chart/settings.ts';
import { same } from '../chart/state-store.ts';
import type { WithInside } from '../inside-rules.ts';
import type { OwnLinkRules } from '../link-rules.ts';
import type {
  ChartType,
  ModuleChart,
  ModuleSettings,
  ModuleTable,
  OptionsOver,
  OtherSymbol,
  Pane,
  ScaleSetting,
} from '../module-types.ts';
import type { OtherRules } from '../other-rules.ts';
import { OURS } from '../ours.ts';
import type { OwnPlaceRules } from '../place-rules.ts';
import type { ChosenScale } from '../scale/scale-in-use.ts';
import { translate } from '../text.ts';
import { isDay } from '../time/periods.ts';
import type { Language, Theme } from '../types.ts';
import type { AttachedModule, HostedChart, ModuleList } from './attached-module.ts';
import type { AttachedSettings } from './attached-settings.ts';
import { guardLayer } from './guard-layer.ts';
import { guardLogarithm } from './guard-logarithm.ts';

// Only what a chart knows, as in `copySymbol`: a theme of the page can have anything else in it. And what is checked is
// what is painted, whatever anybody does with the object later.
const copyTheme = ({ background, grid, text, up, down, crosshair, fontFamily, controls, defaults }: Theme): Theme =>
  Object.freeze({
    background,
    grid,
    text,
    up,
    down,
    crosshair,
    fontFamily,
    ...(controls && { controls: copyControls(controls) }),
    ...(defaults && { defaults: copyDefaults(defaults) }),
  });

const copyControls = ({
  popover,
  border,
  input,
  accent,
  accentForeground,
  primary,
  primaryForeground,
  mutedForeground,
  ring,
  destructive,
  radius,
  glass,
}: NonNullable<Theme['controls']>): Theme['controls'] =>
  Object.freeze({
    popover,
    border,
    input,
    accent,
    accentForeground,
    primary,
    primaryForeground,
    mutedForeground,
    ring,
    destructive,
    radius,
    glass: glass && Object.freeze({ ...glass }),
  });

const copyDefaults = ({ candles, grid, lastPrice }: NonNullable<Theme['defaults']>): Theme['defaults'] =>
  Object.freeze({
    candles: candles && { ...candles },
    grid: grid && { ...grid },
    lastPrice: lastPrice && { ...lastPrice },
  });

// What is missing stays missing: an empty language is the same as none.
const copyLanguage = ({ locale, texts }: Language): Language =>
  Object.freeze({ ...(locale !== undefined && { locale }), ...(texts && { texts: Object.freeze({ ...texts }) }) });

function copyType({ id, name, derived, layer }: ChartType, module: AttachedModule): ChartType {
  if (!id || !name || typeof layer?.draw !== 'function') {
    throw new TypeError('setType needs an id, a name and a layer with draw');
  }
  return { id: String(id), name: String(name), derived: Boolean(derived), layer: guardLayer(layer, module) };
}

function copyScale({ logarithm, labels, since }: ScaleSetting, fail: (cause: unknown) => void): ChosenScale {
  if (labels !== undefined && labels?.[OURS] !== 'labels') {
    throw new TypeError('setScale: "labels" must come from @candlespan/chart-types/scales');
  }
  if (since !== undefined && !isDay(since)) {
    throw new TypeError('setScale: "since" must be a day like "2026-03-12"');
  }
  if (
    logarithm !== undefined &&
    [logarithm?.to, logarithm?.from, logarithm?.ticks].some((each) => typeof each !== 'function')
  ) {
    throw new TypeError('setScale needs a logarithm with to, from and ticks');
  }
  return { logarithm: logarithm && guardLogarithm(logarithm, fail), labels: labels as ChosenScale['labels'], since };
}

/** Throws for what no chart can have. */
function copyOver({ grid, prices, modules, up, down, timezone }: OptionsOver, chart: HostedChart): OptionsOver {
  for (const [name, value] of Object.entries({ grid, prices, modules })) {
    if (value !== undefined && typeof value !== 'boolean') {
      throw new TypeError(`"${name}" of setOptions has to be true or false`);
    }
  }
  if (timezone !== undefined && timezone !== 'exchange') {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone });
  }
  const { theme } = chart.page.current;
  chart.checkTheme({ ...theme, ...(up !== undefined && { up }), ...(down !== undefined && { down }) });
  return Object.freeze({ grid, prices, modules, up, down, timezone });
}

type PaneOptions = NonNullable<Parameters<ModuleChart['addPane']>[0]>;

const PLACES: ReadonlySet<unknown> = new Set(['top', 'end', 'left', 'side', 'over']);

/** What one module can do with its chart. The functions work without `this`, so a module can take them apart. */
export function createModuleChart(
  module: AttachedModule,
  chart: HostedChart,
  list: ModuleList,
): ModuleChart<any> & WithInside {
  const tables = new WeakMap<AttachedModule, ModuleTable>();
  return {
    main: { ...addPane(module, chart, list, {}, (value) => formatPrice(module, chart, value)), remove() {} },
    addPane: ({ range, format } = {}) => {
      if (!module.left && range && !isAxis(range)) {
        throw new RangeError(`A pane cannot have an axis from ${range.min} to ${range.max ?? 'its layers'}`);
      }
      const ownFormat = format ?? ((value: number) => chart.formatValue(value));
      return addPane(module, chart, list, { range: range && { ...range }, format }, ownFormat);
    },
    addElement: (place, element) => {
      if (module.left) {
        return () => {};
      }
      // Later it would throw in the code of the chart.
      const isPlace = PLACES.has(place) || (place as Partial<HTMLElement> | null)?.nodeType === 1;
      if (!isPlace || element?.nodeType !== 1) {
        throw new TypeError('addElement needs a place and an element');
      }
      chart.checkElement(element);
      const placed = { place, element };
      module.elements = [...module.elements, placed];
      list.changed();
      return () => {
        if (module.left || !module.elements.includes(placed)) {
          return;
        }
        module.elements = module.elements.filter((each) => each !== placed);
        list.changed();
      };
    },
    // A cleanup too: the chart has to get the focus before it is nowhere.
    focus: () => {
      if (!module.left || module.cleaning) {
        chart.focus();
      }
    },
    watch: (listener) => watch(module, (tell) => chart.state.watch(tell, true), listener),
    settings: settingsFor(module, module.settings),
    link: (given) => {
      if (given?.[OURS] !== 'links') {
        throw new TypeError('link needs `links` of @candlespan/core/links');
      }
      return chart.link(given as OwnLinkRules, module);
    },
    [OURS]: (take) => {
      if (!module.left) {
        chart.inside(take);
      }
    },
    whole: {
      get isTelling() {
        return chart.whole.isTelling;
      },
      hold: (run) => chart.whole.hold(run),
      afterHold: (run) => {
        // What a cleanup asks for is the last word of the module, and comes also when it is gone.
        if (!module.left || module.cleaning) {
          chart.whole.afterHold(run, () => void module.run(run), module.left ? undefined : module);
        }
      },
      saving: {
        get now() {
          return chart.whole.saving.now;
        },
        open: (saved) => void (module.left || chart.whole.saving.open(saved)),
        get isNew() {
          return chart.whole.saving.isNew;
        },
        watch(listener, isNew) {
          if (module.left) {
            return;
          }
          // Not guarded: whoever throws has not stored it, and the chart says so.
          const end = chart.whole.saving.keep(listener, isNew);
          if (module.left) {
            end();
          } else {
            module.unwatch.push(end);
          }
        },
      },
      settings: {
        watchTables: (listener) =>
          watch(module, list.watchTables, (all) =>
            listener(
              all.map((each) => {
                const { name, title, settings } = each;
                const table =
                  tables.get(each) ??
                  Object.freeze({ name, title, fields: settings.fields, settings: settingsFor(module, settings) });
                tables.set(each, table);
                return table;
              }),
            ),
          ),
      },
    },
    watchReadout: (listener) => watch(module, (tell) => chart.watchReadout(tell), listener),
    // A cleanup may still put the symbol back, or tell that it could not save something.
    update: (changes) => {
      if (!module.left || module.cleaning) {
        chart.update(changes);
      }
    },
    loadSymbol: (given, symbol, datafeed) => {
      if (given?.[OURS] !== 'other-symbols') {
        throw new TypeError('loadSymbol needs `otherSymbols` of @candlespan/core/other-symbols');
      }
      checkRequired({ symbol, datafeed: datafeed ?? chart.datafeed() }, ['symbol', 'datafeed']);
      const rules = given as OtherRules;
      if (module.left) {
        return rules.none;
      }
      let loaded!: OtherSymbol;
      const remove = untilItLeaves(module, () => (loaded = chart.loadSymbol(rules, module, symbol, datafeed)).remove);
      // With this one the module forgets it too, and nothing holds its bars any more.
      return Object.assign(loaded, { remove });
    },
    datafeed: () => chart.datafeed(),
    scope: () => (module.left ? Object.freeze({ signal: AbortSignal.abort() }) : chart.scope()),
    notice: (text) => {
      const own = String(text ?? '');
      if (module.left || own === module.notice) {
        return;
      }
      module.notice = own;
      list.changed();
    },
    reportError: (error) => {
      if (!module.left || module.cleaning) {
        list.report(module.name, error);
      }
    },
    redraw: () => {
      if (!module.left) {
        chart.redraw();
      }
    },
    show: async (given, place) => {
      if (given?.[OURS] !== 'places') {
        throw new TypeError('show needs `places` of @candlespan/core/places');
      }
      return !module.left && (await chart.show(given as OwnPlaceRules, place, module)) && !module.left;
    },
    takeSelection: (lost) =>
      untilItLeaves(module, (end) =>
        chart.takeSelection(() => {
          end();
          if (!module.left) {
            module.run(lost);
          }
        }),
      ),
    addKeys: (listener) =>
      untilItLeaves(module, () =>
        chart.addKeys((event) => {
          let taken: unknown;
          if (!module.left) {
            module.run(() => (taken = listener(event)));
          }
          return taken === true;
        }),
      ),
    takeInput: (rules) => chart.takeInput(rules, module),
    addMenu: (part) => untilItLeaves(module, () => chart.addMenu(part, module)),
    setTheme: (theme) => {
      let own!: Theme;
      if (module.left || !module.run(() => chart.checkTheme((own = copyTheme(theme))))) {
        return;
      }
      module.theme = own;
      list.changed();
    },
    checkTheme: (theme) => chart.checkTheme(copyTheme(theme)),
    setLanguage: (language) => {
      let own!: Language;
      // A malformed locale would throw in every frame.
      if (module.left || !module.run(() => Intl.getCanonicalLocales((own = copyLanguage(language)).locale))) {
        return;
      }
      module.language = own;
      list.changed();
    },
    setType: (type) => {
      let own!: ChartType | null;
      if (module.left || !module.run(() => (own = type === null ? null : copyType(type, module)))) {
        return;
      }
      module.type = own;
      list.changed();
    },
    setScale: (setting) => {
      const fail = (cause: unknown) => {
        module.run(() => {
          throw cause;
        });
        // Also after the module has left: a drag can still hold its scale.
        list.changed();
      };
      let own: ChosenScale | undefined;
      if (module.left || !module.run(() => (own = setting === null ? undefined : copyScale(setting, fail)))) {
        return;
      }
      module.scale = own;
      list.changed();
    },
    setOptions: (over) => {
      let own!: OptionsOver | null;
      if (
        module.left ||
        !module.run(() => (own = over === null ? null : copyOver(over, chart))) ||
        same(own, module.over)
      ) {
        return;
      }
      module.over = own;
      list.changed();
    },
    watchOptions: (listener) => watch(module, (tell) => chart.page.watch(tell, true), listener),
    text: (english, values) => translate(list.language(), english, values),
  };
}

/** The settings of a module, also for another one. `module` hears of them as long as it is there. */
const settingsFor = (module: AttachedModule, settings: AttachedSettings): ModuleSettings<any> => ({
  get now() {
    return settings.store.current.now;
  },
  get from() {
    return settings.store.current.from;
  },
  get fixed() {
    return settings.store.current.fixed;
  },
  get opened() {
    return settings.store.current.opened;
  },
  watch: (listener) =>
    watch(
      module,
      (tell) => settings.store.watch(tell, true),
      () => listener(),
    ),
  set: (changes, home) => settings.set(changes, home),
  setDefaults: (changes) => settings.setDefaults(changes),
});

/** For what the chart takes back when the module leaves. `start` returns how, and gets what to call if it is over before. */
function untilItLeaves(module: AttachedModule, start: (end: () => void) => () => void): () => void {
  if (module.left) {
    return () => {};
  }
  let stop = () => {};
  const end = () => {
    module.open.delete(end);
    stop();
  };
  module.open.add(end);
  stop = start(end);
  // Another module, which has heard of it, may have taken this one out.
  if (module.left) {
    stop();
  }
  return end;
}

/** `start` tells the value of now before it returns. */
function watch<T>(
  module: AttachedModule,
  start: (tell: (value: T) => void) => () => void,
  listener: (value: T) => void,
): void {
  const unwatch = start((value) => {
    if (!module.left) {
      module.run(() => listener(value));
    }
  });
  // It may have left before, or in the first call.
  if (module.left) {
    unwatch();
  } else {
    module.unwatch.push(unwatch);
  }
}

/** That the format of the page throws is no failure of a module that asks for a text. */
function formatPrice(module: AttachedModule, chart: HostedChart, value: number): string {
  try {
    return chart.formatPrice(value);
  } catch (failure) {
    if (module.inFrame || !(failure instanceof FormatFailure)) {
      throw failure;
    }
    chart.formatFailed(failure);
    return failure.usual;
  }
}

function addPane(
  module: AttachedModule,
  chart: HostedChart,
  list: ModuleList,
  { range, format }: PaneOptions,
  ownFormat: Pane['format'],
): Pane {
  const exists = () => module.panes.includes(source);
  let source: PaneSource = {
    key: {},
    layers: [],
    range,
    format: format && ((value) => (exists() ? module.guard(() => String(format(value))) : '')),
  };
  const setPanes = (panes: readonly PaneSource[]) => {
    module.panes = panes;
    list.changed();
  };
  const change = (changes: Partial<PaneSource>) => {
    const old = source;
    source = { ...old, ...changes };
    setPanes(module.panes.map((each) => (each === old ? source : each)));
  };
  if (!module.left) {
    setPanes([...module.panes, source]);
  }
  return {
    addLayer: (layer) => {
      if (!exists()) {
        return () => {};
      }
      const guarded = module.guardedOf(layer);
      let isOn = true; // what this call has added. The same layer may have been put on anew since
      change({ layers: [...source.layers, guarded] });
      return () => {
        if (isOn && exists() && source.layers.includes(guarded)) {
          change({ layers: source.layers.filter((each) => each !== guarded) });
        }
        isOn = false;
      };
    },
    addElement: (element, place) => {
      if (!exists()) {
        return () => {};
      }
      if (element?.nodeType !== 1) {
        throw new TypeError('addElement needs an element and its place');
      }
      chart.checkElement(element);
      const has = () => exists() && source.elements!.includes(added);
      const added: PaneElement = {
        element,
        // The frame that is being drawn can still have one that was taken back meanwhile.
        place: (frame, crosshair) =>
          has()
            ? module.guard(() => {
                const point = place(frame, crosshair);
                return point && { x: point.x, y: point.y };
              })
            : null,
      };
      change({ elements: [...(source.elements ?? []), added] });
      return () => {
        if (has()) {
          change({ elements: source.elements!.filter((each) => each !== added) });
        }
      };
    },
    format: ownFormat,
    remove: () => {
      if (exists()) {
        setPanes(module.panes.filter((each) => each !== source));
      }
    },
  };
}
