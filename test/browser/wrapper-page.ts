// What the pages of all wrappers have in common: window.wrapper, which the tests in wrapper-*.ts use, and window.app, the chart under test.
import type { ChartOptions } from '../../src/index.ts';
import type { ModuleEntry } from '../../src/module-types.ts';
import type { Chart } from '../../src/types.ts';
import type { FakeDatafeed } from '../helpers/fake-datafeed.ts';
import './page.ts';

/** The options of the chart, and what the page itself puts on the element around it. */
export type PageProps = ChartOptions<ModuleEntry> & {
  className?: string | undefined;
  style?: Record<string, string> | undefined;
};

export interface App {
  readonly box: HTMLElement;
  /** What the page has of the chart: null while there is none. */
  readonly ref: { readonly current: Chart<ModuleEntry> | null };
  feed: FakeDatafeed;
  /** The charts that were made in it, how often the component of the page has rendered, and how often it was asked for the options. */
  readonly seen: { charts: number; parent: number; component: number };
  props: PageProps;
  canvas(): HTMLCanvasElement;
  /** Renders the page again. Without `keep` the chart gets nothing but these props. To be awaited: not every framework is done at once. */
  set(props: Partial<PageProps>, keep?: boolean): void;
  /** As `set`, but before the page has rendered. The next `set` renders it, or the framework does so by itself. */
  choose(props: Partial<PageProps>): void;
  /** Takes the component around the chart away and brings it back, as a condition in the page does. To be awaited. */
  show(isShown: boolean): void;
  /** To be awaited. */
  unmount(): void;
}

export interface WrapperPage {
  mount(given?: Partial<PageProps>): App;
  /**
   * A chart with a panel "News" and a dialog "Deposit", in a page that provides a name. The component in both writes into window.news.
   * `isStrict`: in the strictest mode that the framework has for development.
   */
  mountContent(isStrict?: boolean): App;
  feed(more?: Partial<FakeDatafeed>): FakeDatafeed;
  look(): ModuleEntry[];
  readonly style: Record<string, string>;
}

declare global {
  interface Window {
    wrapper: WrapperPage;
    app: App;
    /** What the component in a panel went through. */
    news: string[];
    newsFails: boolean;
    rename(name: string): void;
  }
}

/** Counts the charts that are created in `box`. */
export function countCharts(box: HTMLElement, seen: { charts: number }): void {
  const known = new Set<Node>();
  const isChart = (node: Node) => node instanceof HTMLElement && node.matches('[role=group][aria-roledescription]');
  // In the order of events, so it also sees a chart that is gone already. One that got a row above it was moved.
  new MutationObserver((records) => {
    for (const { addedNodes } of records) {
      for (const node of addedNodes) {
        if (isChart(node)) {
          known.add(node);
        }
      }
    }
    seen.charts = known.size;
  }).observe(box, { childList: true, subtree: true });
}

export const canvasIn = (box: HTMLElement) => box.querySelector<HTMLCanvasElement>('canvas[data-layer=base]')!;

/** 120 daily bars, unless `pages` says something else. */
export const feed = (more: Partial<FakeDatafeed> = {}) =>
  Object.assign(
    new window.harness.FakeDatafeed(),
    { pages: [window.harness.generateBars(120, { step: 86_400_000 })] },
    more,
  );

/** What a chart in pure colors has in its list. */
export const look = () => [window.harness.theme(window.harness.colors), window.harness.language({ locale: 'en-US' })];

export const style = { width: '800px', height: '500px' };

export const propsOf = (given: Partial<PageProps>): PageProps & { datafeed: FakeDatafeed } => ({
  symbol: 'AAPL',
  interval: '1D',
  modules: look(),
  style,
  ...given,
  datafeed: (given.datafeed ?? feed()) as FakeDatafeed,
});
