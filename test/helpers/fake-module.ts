import { vi } from 'vitest';
import { reportError } from '../../src/chart/report-error.ts';
import { Readouts } from '../../src/chart/readout.ts';
import { PageReports } from '../../src/chart/page-reports.ts';
import { pageOptions } from '../../src/chart/layers.ts';
import { settingsOf } from '../../src/chart/settings.ts';
import { StateStore } from '../../src/chart/state-store.ts';
import { ModuleKeys } from '../../src/chart/module-keys.ts';
import { Selection } from '../../src/chart/selection.ts';
import { SymbolScope } from '../../src/chart/symbol-scope.ts';
import { layersOf } from '../../src/chart/panes.ts';
import type { PartOwner } from '../../src/menu-rules.ts';
import type { FormatFailure } from '../../src/chart/price-format.ts';
import { ModuleFailure, type HostedChart } from '../../src/host/attached-module.ts';
import { ModuleHost } from '../../src/host/module-host.ts';
import type {
  ChartModule,
  Frame,
  Layer,
  MenuPart,
  MenuRules,
  ModuleChart,
  OtherSymbol,
  Painter,
  TakenInput,
} from '../../src/module-types.ts';
import type { ChartError, ChartOptions, ChartState, Theme } from '../../src/types.ts';
import type { SymbolOwner } from '../../src/other-rules.ts';
import { FakeDatafeed } from './fake-datafeed.ts';
import { withRows, type PlainLayer } from './plain-layer.ts';

export const themeOf = (background: string): Theme => ({
  background,
  grid: '#222222',
  text: '#eeeeee',
  up: '#00ff00',
  down: '#ff0000',
  crosshair: '#0000ff',
  fontFamily: 'sans-serif',
});

const initial: ChartState = {
  symbol: 'AAPL',
  info: { id: 'AAPL', name: 'Apple', tickSize: 0.01, timezone: 'UTC', intervals: ['1D'] },
  interval: '1D',
  timezone: 'UTC',
  status: 'ready',
  message: null,
  live: true,
  theme: themeOf('default'),
  language: {},
  chartType: 'candles',
  scale: 'linear',
  priceLabels: 'price',
  barWidth: 8,
};

/** The chart around a host. Like the real one it publishes its state as soon as something changed. */
export class FakeChart implements HostedChart {
  readonly state = new StateStore(initial);
  readonly page = new StateStore(pageOptions(settingsOf({} as ChartOptions), initial.theme));
  readonly readouts = new Readouts(() => undefined);
  readonly errors: ChartError[] = [];
  readonly formatFailures: FormatFailure[] = [];
  readonly on = { modulesChanged() {}, report(_error: ChartError) {} }; // code of the page, set by a test
  changes = 0; // calls of modulesChanged
  redraws = 0;
  readonly selection = new Selection();
  readonly keys = new ModuleKeys();
  focused = 0; // calls of focus
  private readonly symbolScope = new SymbolScope(initial.symbol);
  readonly host: ModuleHost = new ModuleHost(this);
  readonly log: string[] = []; // what became of other symbols
  readonly loaded: { owner: SymbolOwner; symbol: OtherSymbol }[] = [];
  readonly feed = new FakeDatafeed();

  /** How many the state still has. */
  get watchers(): number {
    return (this.state as unknown as { watchers: Set<unknown> }).watchers.size;
  }

  update(changes: Parameters<HostedChart['update']>[0]): void {
    this.state.set({ ...this.state.current, ...changes });
  }

  scope() {
    return this.symbolScope.current;
  }

  formatPrice(value: number): string {
    return `$${value}`;
  }

  formatFailed(failure: FormatFailure): void {
    this.formatFailures.push(failure);
  }

  formatValue(value: number): string {
    return `~${value}`;
  }

  watchReadout(listener: Parameters<HostedChart['watchReadout']>[0]) {
    return this.readouts.watch(listener);
  }

  checkElement(): void {}

  readonly reports = new PageReports();
  readonly linkCalls: unknown[][] = [];
  used = () => {}; // as if somebody had pressed in the chart
  readonly whole: HostedChart['whole'] = {
    isTelling: false,
    saving: {
      now: {},
      isNew: undefined,
      open: (saved) => void this.linkCalls.push(['open', saved]),
      keep: (keeper) => (this.linkCalls.push(['keep', keeper]), () => void this.linkCalls.push(['end', keeper])),
    },
    hold: (run) => this.reports.hold(run),
    afterHold: (...report) => this.reports.tell(...report),
  };

  link: HostedChart['link'] = () => ({
    watchUse: (listener) => void (this.used = listener),
    mark: (...given) => void this.linkCalls.push(['mark', ...given]),
    placeRow: (...given) => void this.linkCalls.push(['row', ...given]),
    crosshair: { watch() {}, show: (at) => void this.linkCalls.push(['crosshair', at]) },
  });

  inside: HostedChart['inside'] = () => {};

  readonly shown: Parameters<HostedChart['show']>[1][] = [];

  async show(_: unknown, place: Parameters<HostedChart['show']>[1]) {
    this.shown.push(place);
    return true;
  }

  takeSelection(lost: () => void) {
    return this.selection.take(lost);
  }

  addKeys(listener: (event: KeyboardEvent) => boolean) {
    return this.keys.add(listener);
  }

  readonly parts = new Map<MenuPart | MenuRules, PartOwner>();

  addMenu(part: MenuPart | MenuRules, module: PartOwner) {
    this.parts.set(part, module);
    return () => void this.parts.delete(part);
  }

  takeInput(..._: Parameters<HostedChart['takeInput']>): TakenInput {
    throw new Error('No test of a module without a chart takes the input');
  }

  datafeed() {
    return this.feed;
  }

  loadSymbol(...[rules, owner, name]: Parameters<HostedChart['loadSymbol']>): OtherSymbol {
    this.log.push(`load ${name}`);
    const symbol: OtherSymbol = { ...rules.none, remove: () => void this.log.push(`remove ${name}`) };
    this.loaded.push({ owner, symbol });
    return symbol;
  }

  /** What the layer becomes that stands in the prices of another symbol. */
  otherLayer: HostedChart['otherLayer'] = (layer) => layer;

  focus(): void {
    this.focused++;
  }

  redraw(): void {
    this.redraws++;
  }

  modulesChanged(): void {
    this.changes++;
    const { theme = initial.theme, language = {} } = this.host;
    this.state.set({ ...this.state.current, theme, language });
    this.on.modulesChanged();
  }

  report(error: ChartError): void {
    this.errors.push(error);
    reportError(this.on.report, error);
  }

  checkTheme = (theme: Theme): void => {
    if (!theme.background || [theme.background, theme.up, theme.down].includes('nope')) {
      throw new TypeError('Invalid theme color');
    }
  };

  /** Calls every function of every layer, as a frame does. A module that fails is taken out and the frame starts again. */
  frame(): void {
    for (;;) {
      try {
        return drawAll(this.host);
      } catch (error) {
        if (!(error instanceof ModuleFailure)) {
          throw error;
        }
        this.host.fail(error);
      }
    }
  }
}

function drawAll({ panes }: ModuleHost): void {
  const data = { bars: [], symbol: initial.info!, complete: true, interval: '1D', waited: 0 } as const;
  const layers = panes.flatMap(layersOf);
  for (const layer of layers) {
    layer.update?.(data);
  }
  for (const layer of layers) {
    layer.range?.(0, 1);
  }
  for (const layer of layers) {
    layer.draw({} as Painter, {} as Frame);
  }
  for (const layer of layers) {
    layer.legend?.(0);
  }
  for (const layer of layers) {
    void layer.history;
  }
  for (const { format } of panes) {
    format?.(1);
  }
}

/** `charts` has what it got from every attach, `cleanup` hears of every cleanup. */
export function fakeModule(name: string, attach: (chart: ModuleChart) => void | (() => void) = () => {}) {
  const charts: ModuleChart[] = [];
  const cleanup = vi.fn<() => void>();
  return {
    name,
    charts,
    cleanup,
    attach(chart: ModuleChart) {
      charts.push(chart);
      const own = attach(chart);
      return () => {
        cleanup();
        own?.();
      };
    },
  };
}

/** A layer that can be told from others by the label of its legend row. */
export const row = (label: string, layer: Partial<PlainLayer> = {}): Layer =>
  withRows({
    draw() {},
    legend: () => ({ label, values: [] }),
    ...layer,
  });

/** A module with one layer in the main pane, a pane with one layer, and an element. All have its name. */
export const fullModule = (name: string) =>
  fakeModule(name, (chart) => {
    chart.main.addLayer(row(name));
    chart.addPane().addLayer(row(name));
    chart.addElement('top', element(name));
  });

/** There is no DOM in these tests, and the host needs none. It only checks that it gets an element. */
export const element = (name: string) => ({ name, nodeType: 1 }) as unknown as HTMLElement;

/** The labels of the layers in each pane. */
export const labels = ({ panes }: ModuleHost) =>
  panes.map(({ layers }) => layers.map((layer) => layer.legend!(0)?.label));

export const elementNames = ({ elements }: ModuleHost, place: 'top' | 'end' | 'side' = 'top') =>
  elements[place].map((each) => (each as unknown as { name: string }).name);

/** A promise of a module that a test keeps or breaks. */
export function lazy() {
  let arrive!: (module: ChartModule) => void;
  let fail!: (reason: unknown) => void;
  const entry = vi.fn(
    () =>
      new Promise<ChartModule>((resolve, reject) => {
        arrive = resolve;
        fail = reject;
      }),
  );
  const settle = async (act: () => void) => {
    act();
    await new Promise((resolve) => setTimeout(resolve));
  };
  return {
    entry,
    arrive: (module: unknown) => settle(() => arrive(module as ChartModule)),
    fail: (reason: unknown) => settle(() => fail(reason)),
  };
}
