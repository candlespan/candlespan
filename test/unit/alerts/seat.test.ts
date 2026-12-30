import { expect, test } from 'vitest';
import { Seat, type ChartData } from '../../../src/alerts/seat.ts';
import type { ChartState } from '../../../src/types.ts';

const symbol = (id: string) => ({ id, name: id, tickSize: 0.01, timezone: 'UTC', intervals: ['1m', '1h'] });
const state = (more: object = {}) =>
  ({ symbol: 'AAPL', info: symbol('AAPL'), interval: '1m', status: 'ready', ...more }) as unknown as ChartState;
const data = (more: object = {}) =>
  ({
    symbol: symbol('AAPL'),
    interval: '1m',
    complete: false,
    waited: 0,
    bars: [{ time: 0, open: 1, high: 1, low: 1, close: 1 }],
    ...more,
  }) as ChartData;

function setup() {
  const errors: string[] = [];
  const chart = { feed: { name: 'one' } };
  const seat = new Seat({
    datafeed: () => chart.feed as never,
    reportError: (error) => void errors.push((error as Error).message),
  });
  return { seat, chart, errors };
}
/** A seat whose source was given, and with a picture. */
function drawn() {
  const all = setup();
  all.seat.sourceGiven();
  all.seat.setState(state());
  all.seat.setData(data());
  all.seat.drawn();
  return all;
}

test('the alerts stand only on bars of the symbol and the interval that the chart has now', () => {
  const { seat } = setup();
  expect(seat.now).toBeNull();
  seat.setState(state());
  expect(seat.now).toBeNull();
  const bars = data();
  seat.setData(bars);
  expect([seat.now === bars, seat.watched === bars]).toEqual([true, true]);
  for (const other of [{ status: 'loading' }, { interval: '1h' }, { info: symbol('MSFT') }, { info: undefined }]) {
    seat.setState(state(other));
    expect([other, seat.now]).toEqual([other, null]);
  }
  seat.setState(state());
  seat.setData(data({ bars: [] }));
  expect(seat.now).toBeNull();
});

test('on another datafeed they do not stand until the page names their source again, and the page is told once', () => {
  const { seat, chart, errors } = drawn();
  expect([seat.now !== null, errors]).toEqual([true, []]);
  chart.feed = { name: 'two' };
  expect([seat.now, seat.now, errors]).toEqual([
    null,
    null,
    [expect.stringContaining('The chart has another datafeed')],
  ]);
  // Nothing is learned from a picture without them.
  seat.drawn();
  expect([seat.now, errors.length]).toEqual([null, 1]);
  seat.sourceGiven();
  expect(seat.now).not.toBeNull();
  seat.drawn();
  chart.feed = { name: 'three' };
  expect([seat.now, errors.length]).toEqual([null, 2]);
});

test('the order in which a page gives a datafeed and its source is no matter', () => {
  const { seat, chart, errors } = drawn();
  seat.sourceGiven();
  chart.feed = { name: 'two' };
  expect([seat.now !== null, errors]).toEqual([true, []]);
});

test('without a picture the symbol alone is enough to be watched, but only when one is missing for long', () => {
  const { seat } = setup();
  expect(seat.watched).toBeNull();
  seat.setState(state());
  expect(seat.watched).toBeNull();
  seat.notDrawn();
  expect([seat.now, seat.watched]).toEqual([
    null,
    { symbol: symbol('AAPL'), interval: '1m', complete: false, bars: [], waited: 0 },
  ]);
  for (const other of [{ status: 'loading' }, { info: undefined }]) {
    seat.setState(state(other));
    expect(seat.watched).toBeNull();
  }
  seat.setState(state());
  const bars = data();
  seat.setData(bars);
  expect(seat.watched).toBe(bars);
  // The next symbol has to wait for its own picture.
  seat.setState(state({ info: symbol('MSFT') }));
  expect(seat.watched).toBeNull();
});

test('in the background another datafeed is not watched either', () => {
  const { seat, chart } = drawn();
  chart.feed = { name: 'two' };
  seat.notDrawn();
  expect(seat.watched).toBeNull();
});
