import { vi } from 'vitest';
import { attachAlerts } from '../../src/alerts/attach.ts';
import type { AlertLayer } from '../../src/alerts/layer.ts';
import { readOptions } from '../../src/alerts/options.ts';
import type { AlertChange, AlertOptions, AlertRow, AlertSource } from '../../src/alerts/types.ts';
import { translate } from '../../src/text.ts';
import { dark } from '../../src/theme.ts';
import type { Bar, ChartState, Language, LiveHandlers } from '../../src/types.ts';
import type { MenuPart, ModuleChart } from '../../src/module-types.ts';
import { domGlobals, type DomElement } from './fake-dom.ts';
import { settle } from './some-alerts.ts';
import { FakeClock } from './fake-clock.ts';

type ElementPlace = Parameters<ModuleChart['main']['addElement']>[1];

export const MINUTE = 60_000;
export const DAY = 86_400_000;
/** On the wall when a chart begins. */
export const NOW = 100 * DAY;
/** `minute`: from now on. */
export const bar = (minute: number, close: number): Bar => ({
  time: NOW + minute * MINUTE,
  open: close,
  high: close,
  low: close,
  close,
});

/** For `beforeEach`. */
export function fakeBrowser(): void {
  const globals = domGlobals();
  Object.assign(globals.document, { hidden: false, body: null, addEventListener() {}, removeEventListener() {} });
  const outside = {
    window: { dispatchEvent() {}, addEventListener() {}, removeEventListener() {} },
    removeEventListener() {},
    innerWidth: 1000,
    innerHeight: 800,
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
  };
  for (const [name, value] of Object.entries({ ...globals, ...outside })) {
    vi.stubGlobal(name, value);
  }
}

/** The whole module on a chart without a browser. */
export async function chartWith(
  options: AlertOptions,
  {
    tickSize = 0.01,
    isDrawn = true,
    timezone = undefined as string | undefined,
    canPaint = (_: string): boolean => true,
  } = {},
) {
  const clock = new FakeClock();
  const root = (document as unknown as { createElement(tag: string): DomElement }).createElement('div');
  const errors: string[] = [];
  const notices: string[] = [];
  const heard: ((state: ChartState) => void)[] = [];
  const menus: MenuPart[] = [];
  /** Where each element of the plot stands, by its `data-part`. */
  const places = new Map<string | null, ElementPlace>();
  let redraws = 0;
  const handlers: LiveHandlers[] = [];
  const feed = { past: async (): Promise<readonly Bar[]> => [], pastAsked: 0, isDown: false };
  let notice: string | null = null;
  let layer!: AlertLayer;
  let owner = new AbortController();
  let language: Language = { locale: 'en' };
  const infoOf = (id: string) => ({ id, name: id, tickSize, timezone: 'UTC', intervals: ['1m', '1D'] });
  const stateOf = (id: string) =>
    ({
      symbol: id,
      info: infoOf(id),
      interval: '1m',
      theme: dark,
      language,
      status: 'ready',
      live: true,
      timezone,
    }) as unknown as ChartState;
  let datafeed = {
    resolveSymbol: async (symbol: string) => infoOf(symbol),
    getBars: async ({ before }: { before?: number }) => (before === undefined ? [] : (feed.pastAsked++, feed.past())),
    subscribeBars(_: unknown, each: LiveHandlers) {
      if (feed.isDown) {
        throw new Error('one stream only');
      }
      handlers.push(each);
      return () => {};
    },
  };
  const add = (element: DomElement) => (root.append(element), () => element.remove());
  const chart = {
    main: {
      addLayer: (each: AlertLayer) => void (layer = each),
      addElement: (element: DomElement, place: ElementPlace) => (
        places.set(element.getAttribute('data-part'), place),
        add(element)
      ),
    },
    addElement: (_: string, element: DomElement) => add(element),
    text: (words: string, values: Record<string, never> = {}) => translate(language, words, values),
    scope: () => owner,
    datafeed: () => datafeed,
    focus() {},
    redraw: () => void redraws++,
    addMenu: (menu: MenuPart) => void menus.push(menu),
    notice(text: string | null) {
      notice = text;
      if (text) {
        notices.push(text);
      }
    },
    reportError: (error: unknown) => void errors.push((error as Error).message),
    watch(listener: (state: ChartState) => void) {
      heard.push(listener);
      listener(stateOf('AAPL'));
    },
  };
  const { api, cleanup } = attachAlerts(chart as never, readOptions({}, options), {
    clock,
    wall: () => NOW + clock.now(),
    canPaint,
    measure: () => 50,
  });
  const load = (id = 'AAPL', close = 99, bars = [bar(-2, close), bar(-1, close), bar(0, close)]) =>
    layer.update({ symbol: infoOf(id), interval: '1m', complete: false, bars } as never);
  if (isDrawn) {
    load();
  }
  api.update({});
  const pass = async (milliseconds: number) => (clock.advance(milliseconds), settle());
  await pass(0);
  await settle();
  const said = (element: DomElement = root): string =>
    element.style.display === 'none'
      ? ''
      : element.children.length
        ? element.children.map(said).filter(Boolean).join(' ')
        : element.tag === 'input'
          ? `[${element.value}]`
          : element.textContent;
  return {
    api,
    errors,
    notices,
    feed,
    clock,
    pass,
    cleanup,
    root,
    said,
    places,
    layer: () => layer,
    get redraws() {
      return redraws;
    },
    /** What a press with the right button offers at a price. */
    menuAt: (area: string, price: number | null) =>
      [...(menus[0]!.items!({ area, price } as never)?.items ?? [])] as { label: string; run(): void }[],
    /** The page gives the chart another datafeed. */
    otherDatafeed: () => void (datafeed = { ...datafeed }),
    /** What stands on the chart now. */
    get notice() {
      return notice;
    },
    draw: (...bars: Bar[]) => load('AAPL', 99, bars.length ? bars : undefined),
    async show(id: string, close = 99) {
      const before = owner;
      owner = new AbortController();
      before.abort();
      heard.forEach((listener) => listener(stateOf(id)));
      load(id, close);
      api.update({});
      await settle();
    },
    speak(next: Language) {
      language = next;
      heard.forEach((listener) => listener(stateOf('AAPL')));
    },
    async send(...bars: Bar[]) {
      for (const each of bars) {
        handlers.at(-1)!.onBar(each);
      }
      await settle();
    },
    get subscriptions() {
      return handlers.length;
    },
    async press(name: string) {
      const button = root
        .all('button')
        .find((each) => !each.isHidden && (each.textContent === name || each.title === name))!;
      button.fire('click', { detail: 1 });
      await settle();
    },
    input: (name: string) => root.all('input').find((each) => each.getAttribute('aria-label') === name)!,
  };
}

/** A plain server without revisions, whose answers a test gives. */
export function plainServer(alerts: AlertRow[]) {
  const server = {
    alerts,
    saved: [] as AlertChange[],
    answer: (async () => undefined) as (change: AlertChange) => Promise<unknown>,
    changed: () => {},
  };
  const source: AlertSource = {
    getAlerts: async () => ({ alerts: server.alerts }),
    save: async (change) => (server.saved.push(change), server.answer(change)) as never,
    watch: (changed) => ((server.changed = changed), () => {}),
  };
  return { server, source };
}
export const hit = (price: number) => ({ fired: { time: NOW, price } });
