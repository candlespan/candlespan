// Checked by `npm run check` and never run: what a page runs the chart with.
import { createChart, type Bar, type Datafeed } from '../../src/index.ts';
import { indicators, rsi, sma } from '../../src/indicators.ts';
import { drawings, trendLine } from '../../src/drawings.ts';
import { chartSettings } from '../../src/menus/chart-settings.ts';
import { intervalMenu } from '../../src/menus/interval-menu.ts';
import { picture } from '../../src/picture.ts';
import { symbolSearch } from '../../src/symbol-search.ts';
import { view, type ChartPress } from '../../src/view.ts';

declare const box: HTMLElement;
declare const datafeed: Datafeed;

const chart = createChart(box, {
  symbol: 'AAPL',
  interval: '1D',
  datafeed,
  modules: [
    ...[
      indicators({ available: [sma, rsi], controls: false }),
      drawings({ available: [trendLine] }),
      intervalMenu({ controls: false }),
      chartSettings(),
    ],
    ...[
      symbolSearch({ search: async () => [], controls: false }),
      picture({ caption: { text: 'broker.example', logo: '/logo.svg' } }),
    ],
    view({
      onPress: ({ time, price, bar }: ChartPress) =>
        void [time satisfies number | null, price satisfies number | null, bar satisfies Bar | null],
    }),
  ],
});
const modules = await chart.ready();

// --- the view
const end: () => void = modules.view.times.watch((now) => void (now?.from satisfies number | undefined));
end();
const isShown: boolean = await modules.view.times.set({ from: '2026-01-01', rightBars: 3 });
void isShown;
// @ts-expect-error a range begins somewhere
void modules.view.times.set({ to: '2026-01-01' });
modules.view.prices.set({ low: 1, high: 2 });
modules.view.prices.set({ isAuto: true });
// @ts-expect-error it has two ends
modules.view.prices.set({ low: 1 });
// What `now` gives fits into `set`.
if (modules.view.times.now) void modules.view.times.set(modules.view.times.now);
if (modules.view.prices.now) modules.view.prices.set(modules.view.prices.now);
modules.view.bars.watch((now, changedFrom) => void now?.bars.slice(changedFrom));
// @ts-expect-error the page only reads them
modules.view.bars.set([]);
// @ts-expect-error nor changes what it was given
modules.view.bars.now!.bars[0] = modules.view.bars.now!.bars[1]!;

// --- what opens
modules.indicators.open(box);
modules.indicators.settings.open(modules.indicators.active[0]!, box);
// @ts-expect-error the form is that of one indicator
modules.indicators.settings.open();
// @ts-expect-error an element, and not where it is
modules.intervalMenu.open('#button');
const isOpen: boolean = modules.symbolSearch.isOpen || modules.drawings.list.isOpen;
void isOpen;
modules.drawings.list.open();
// @ts-expect-error it is told by the chart
modules.intervalMenu.isOpen = true;

// --- the picture
const taken: Blob = await modules.picture.take();
void taken;
modules.picture.update({ caption: true });
// @ts-expect-error a logo is an address
modules.picture.update({ caption: { logo: 5 } });
// @ts-expect-error a name that it does not have
picture({ watermark: true });
