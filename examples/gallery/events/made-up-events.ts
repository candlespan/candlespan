import type { ChartEvent, EventRequest, EventSource } from '@candlespan/events';
import { datafeed } from '../made-up-days.ts';

/** Ours, and one of this page. */
export const KINDS = ['trade', 'dividend', 'earnings', 'split', 'rating'] as const;
type Kind = (typeof KINDS)[number];
type OwnEvent = ChartEvent<Kind>;

const symbolId = 'ACME';
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** The bars of the chart, so that each made-up trade has a price that the day really had. */
const { signal } = new AbortController();
const symbol = await datafeed.resolveSymbol(symbolId, signal);
const days = await datafeed.getBars({ symbol, interval: '1D', limit: 300 }, signal);
const at = (back: number) => days.at(-1 - back)!;
const dateOf = (time: number) => new Date(time).toISOString().slice(0, 10);

/** Bought or sold for the last price of a day. */
const trade = (back: number, side: 'buy' | 'sell', units: number, id = `fill-${back}`): OwnEvent => ({
  symbolId,
  id,
  kind: 'trade',
  side,
  time: at(back).time + 15 * HOUR,
  price: at(back).close,
  quantity: { units, unit: 'shares' },
});

const all: OwnEvent[] = [
  trade(96, 'buy', 40),
  trade(70, 'buy', 25),
  trade(52, 'sell', 30),
  trade(31, 'buy', 20),
  // Several on one day, and on days beside each other.
  trade(12, 'sell', 5),
  trade(12, 'sell', 10, 'fill-12b'),
  trade(11, 'sell', 5),
  trade(9, 'buy', 15),
  { symbolId, id: 'dividend-1', kind: 'dividend', time: dateOf(at(84).time), amount: 0.42, currency: 'USD' },
  { symbolId, id: 'dividend-2', kind: 'dividend', time: dateOf(at(21).time), amount: 0.45, currency: 'USD' },
  { symbolId, id: 'dividend-3', kind: 'dividend', time: dateOf(Date.now() + 20 * DAY), amount: 0.45, currency: 'USD' },
  {
    symbolId,
    id: 'earnings-1',
    kind: 'earnings',
    time: dateOf(at(61).time),
    period: 'the third quarter',
    detail: '1.32 USD per share, expected 1.21 USD',
  },
  { symbolId, id: 'earnings-2', kind: 'earnings', time: null, period: 'the fourth quarter' },
  {
    symbolId,
    id: 'rating-1',
    kind: 'rating',
    time: dateOf(at(41).time),
    title: 'Northgate Research: from Hold to Buy',
  },
];

/** Your server. One object is enough for all charts of a page. */
export class MadeUpEvents implements EventSource<Kind> {
  private readonly told = new Set<(fill: OwnEvent) => void>();

  /** Ask for this range here, and pass the signal to `fetch`. The chart leaves out what is more than it has asked for. */
  async getEvents(_request: EventRequest<Kind>, _signal: AbortSignal) {
    return all;
  }

  /** What happens from now on, for example from a socket. */
  watch(_symbolId: string, tell: (change: { changed: OwnEvent[] }) => void) {
    const own = (fill: OwnEvent) => tell({ changed: [fill] });
    this.told.add(own);
    return () => void this.told.delete(own);
  }

  /** What your server would do when an order is filled. */
  buy(units: number) {
    const fill = trade(0, 'buy', units, crypto.randomUUID());
    all.push(fill);
    for (const tell of this.told) {
      tell(fill);
    }
  }
}
