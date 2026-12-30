import { createChart, type Datafeed } from '../../src/index.ts';
import { events, type ChartEvent, type EventSource } from '../../src/events.ts';

declare const box: HTMLElement, datafeed: Datafeed;
declare const socket: { on(id: string, run: (event: ChartEvent) => void): () => void };

const chart = createChart(box, {
  symbol: 'S',
  interval: '1D',
  datafeed,
  modules: [events({ available: ['trade', 'dividend', 'rating'] })],
});
const api = chart.modules.events!;
api.update({ looks: { trade: { text: (event) => event.price.toFixed(2) }, rating: { text: (event) => event.title } } });
api.update({ popup: ({ event }) => void (event.kind === 'rating' && event.title.toUpperCase()) });
api.update({ available: ['trade', 'rating'] });
api.set({ hidden: ['rating'] });
api.now.hidden satisfies readonly ('trade' | 'dividend' | 'rating')[];
// @ts-expect-error news of the page has no price
api.update({ looks: { rating: { text: (event) => event.price } } });
// @ts-expect-error a trade has no headline
api.update({ looks: { trade: { text: (event) => event.title } } });
// @ts-expect-error a kind that is not in the list
api.set({ hidden: ['split'] });
// @ts-expect-error a kind that is not in the list
api.update({ looks: { news: { mark: 'N' } } });
// @ts-expect-error a trade needs a quantity
events({ available: ['trade'], source: [{ kind: 'trade', time: 3, side: 'sell', price: 4, id: '1', symbolId: 'S' }] });
// @ts-expect-error a source cannot bring another kind
events({ available: ['trade'], source: [{ kind: 'news', time: 3, title: 'x', id: '1', symbolId: 'S' }] });
// @ts-expect-error without `available` only ours
events({ source: [{ kind: 'rating', time: 0, id: '1', symbolId: 'S', title: 'x' }] });
// @ts-expect-error a kind of the page has to be in `available`
events<'rating'>({ source: [] });

export const server: EventSource = {
  getEvents: ({ symbolId, from, to }, signal) =>
    fetch(`/events/${symbolId}?from=${from}&to=${to}`, { signal }).then(
      (answer) => answer.json() as Promise<ChartEvent[]>,
    ),
  watch: (symbolId, tell) => socket.on(symbolId, (fill) => tell({ changed: [fill] })),
};
events({ source: server, looks: { split: { text: (event) => String(event.after) } } });

/** A kind that comes later. */
const planned = events<'news' | 'rating'>({ available: ['news'] });
const fixed = createChart(box, { symbol: 'S', interval: '1D', datafeed, modules: [planned], fixed: ['events.hidden'] });
fixed.modules.events!.update({ available: ['rating', 'news'], source: [] });
fixed.modules.events!.set({ hidden: undefined });
// @ts-expect-error no such setting
createChart(box, { symbol: 'S', interval: '1D', datafeed, modules: [planned], fixed: ['events.trade'] });
