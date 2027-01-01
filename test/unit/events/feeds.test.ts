import { getEventListeners } from 'node:events';
import { expect, test, vi } from 'vitest';
import { entriesOf } from '../../../src/events/entries.ts';
import { Feeds } from '../../../src/events/feeds.ts';
import { EventModel } from '../../../src/events/model.ts';
import { rangesOf } from '../../../src/events/range.ts';
import type { ChartEvent, EventRequest, EventSource } from '../../../src/events/types.ts';
import type { ChartState, Datafeed, Interval } from '../../../src/types.ts';
import { bar } from '../../helpers/bars.ts';
import { FakeClock } from '../../helpers/fake-clock.ts';
import { news, trade } from '../../helpers/some-events.ts';

const DAY = 86_400_000;
const KINDS = ['trade', 'news'];
/** In the last bar. */
const NOW = 199.5 * DAY;
const settle = async () => {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve();
  }
};
const infoOf = (id: string) => ({ id, name: id, tickSize: 0.01, timezone: 'UTC', intervals: ['1D' as const] });
const bars = Array.from({ length: 200 }, (_, i) => bar(i * DAY));

/** A source that gives of `all` what it is asked for. */
function asked(all: readonly ChartEvent[]) {
  const requests: EventRequest[] = [];
  const source: EventSource = {
    getEvents(request) {
      requests.push(request);
      return all.filter(({ time }) => Number(time) >= request.from && Number(time) < request.to);
    },
  };
  return { source, requests };
}

/** A chart that shows one symbol after the other, and what its sources are asked. */
function setup(now = NOW) {
  const changed = vi.fn<() => void>();
  const clock = new FakeClock();
  const errors: string[] = [];
  let controller = new AbortController();
  let datafeed = { name: 'first' } as unknown as Datafeed;
  const chart = {
    datafeed: () => datafeed,
    scope: () => ({ signal: controller.signal }),
    reportError: (error: unknown) => void errors.push((error as Error).message),
  };
  const feeds = new Feeds({ chart, clock, today: () => now, changed });
  const log: string[] = [];
  const sourceOf = (name: string, answer: readonly ChartEvent[] = []) => {
    const requests: EventRequest[] = [];
    const source: EventSource = {
      getEvents(request) {
        log.push(`${name} asked for ${request.symbolId}`);
        requests.push(request);
        return answer;
      },
      watch(symbolId) {
        log.push(`${name} watches ${symbolId}`);
        return () => void log.push(`${name} stops`);
      },
    };
    return { source, requests };
  };
  const stateOf = (id: string, status: ChartState['status'], interval: Interval) =>
    ({ info: infoOf(id), status, interval }) as unknown as ChartState;
  const frame = async (from = 180, to = 199) => {
    feeds.drawn({ from, to });
    clock.advance(0);
    await settle();
    clock.advance(100);
    await settle();
  };
  /** `isBarsFirst`: after a reload the bars are drawn before the chart tells of them. */
  const load = async (id: string, interval: Interval = '1D', isBarsFirst = false) => {
    controller.abort();
    controller = new AbortController();
    feeds.setState(stateOf(id, 'loading', interval));
    const data = { bars, symbol: infoOf(id), interval, complete: true };
    if (isBarsFirst) {
      feeds.setChart(data);
    } else {
      feeds.setState(stateOf(id, 'ready', interval));
    }
    if (isBarsFirst) {
      feeds.setState(stateOf(id, 'ready', interval));
    } else {
      feeds.setChart(data);
    }
    await frame();
  };
  return {
    feeds,
    log,
    errors,
    changed,
    sourceOf,
    stateOf,
    load,
    frame,
    reloadSymbol: () => controller.abort(),
    /** How many wait for the end of the symbol. */
    waiting: () => getEventListeners(controller.signal, 'abort').length,
    setDatafeed: (name: string) => void (datafeed = { name } as unknown as Datafeed),
  };
}

test('a list counts while its chart has bars, and is gone while another symbol loads', async () => {
  const { feeds, load, frame } = setup();
  const list = [trade(0)];
  feeds.setSource(list, KINDS, true);
  expect(feeds.now.events).toEqual([]);
  await load('AAPL');
  expect(feeds.now).toMatchObject({ events: list, state: 'here' });
  feeds.setState({ status: 'loading', info: null, interval: '1D' } as unknown as ChartState);
  expect(feeds.now.events).toEqual([]);
  await frame();
  expect(feeds.now.events).toEqual([]);
});

test.each([false, true])(
  'from A to B and back to A each one is asked anew, and the watch of before is over (bars first: %s)',
  async (isBarsFirst) => {
    const { feeds, load, log, sourceOf } = setup();
    feeds.setSource(sourceOf('it').source, KINDS, true);
    for (const id of ['A', 'B', 'A']) {
      await load(id, '1D', isBarsFirst);
    }
    expect(log).toEqual([
      'it watches A',
      'it asked for A',
      'it stops',
      'it watches B',
      'it asked for B',
      'it stops',
      'it watches A',
      'it asked for A',
    ]);
    feeds.end();
    expect(log.at(-1)).toBe('it stops');
  },
);

test('another account: its events are gone before the old source is stopped, and the new one is asked', async () => {
  const { feeds, load, frame, log, sourceOf } = setup();
  const first = sourceOf('ann', [trade(190 * DAY, { symbolId: 'A' })]);
  let seen: unknown;
  feeds.setSource({ ...first.source, watch: () => () => void (seen = feeds.now.events) }, KINDS, true);
  await load('A');
  expect(feeds.now.events).toHaveLength(1);
  feeds.setSource(sourceOf('bob').source, KINDS, true);
  expect(seen).toEqual([]);
  expect(feeds.now.events).toEqual([]);
  await frame();
  expect(log).toEqual(['ann asked for A', 'bob watches A', 'bob asked for A']);
  feeds.setSource([], KINDS, true);
  expect(log.at(-1)).toBe('bob stops');
});

test('another interval and other kinds ask again, and the same kinds in another order do not', async () => {
  const { feeds, load, frame, sourceOf } = setup();
  const { source, requests } = sourceOf('it');
  feeds.setSource(source, KINDS, true);
  await load('A');
  feeds.setSource(source, ['news', 'trade'], false);
  await frame();
  expect(requests).toHaveLength(1);
  await load('A', '1W');
  feeds.setSource(source, ['news'], false);
  await frame();
  expect(requests.map(({ available }) => available)).toEqual([KINDS, ['news', 'trade'], ['news']]);
  feeds.setSource(source, [], false);
  await frame();
  expect(requests).toHaveLength(3);
});

test('with another datafeed nothing is shown until the page gives its source, and says why', async () => {
  const { feeds, load, frame, errors, setDatafeed } = setup();
  const list = [trade(0)];
  feeds.setSource(list, KINDS, true);
  await load('A');
  setDatafeed('second');
  await load('A');
  expect(feeds.now.events).toEqual([]);
  expect(errors).toEqual([expect.stringContaining('The chart has another datafeed')]);
  // The same list can be right for both.
  feeds.setSource(list, KINDS, true);
  await frame();
  expect(feeds.now.events).toEqual(list);
});

test('the source can also come before the datafeed that it belongs to', async () => {
  const { feeds, load, errors, setDatafeed } = setup();
  feeds.setSource([trade(0)], KINDS, true);
  await load('A');
  feeds.setSource([trade(1)], KINDS, true);
  setDatafeed('second');
  await load('A');
  expect(feeds.now.events).toEqual([trade(1)]);
  expect(errors).toEqual([]);
});

test('it can end in a callback of its source', async () => {
  const { feeds, load, log } = setup();
  const getEvents = vi.fn(() => []);
  feeds.setSource({ getEvents, watch: () => (feeds.end(), () => void log.push('stopped')) }, KINDS, true);
  await load('A');
  expect(log).toEqual(['stopped']);
  expect(getEvents).not.toHaveBeenCalled();
});

test('two charts that share a source end by themselves', async () => {
  const [one, other] = [setup(), setup()];
  const { source } = one.sourceOf('it');
  one.feeds.setSource(source, KINDS, true);
  other.feeds.setSource(source, KINDS, true);
  await one.load('A');
  await other.load('A');
  one.feeds.end();
  expect(one.log.filter((each) => each === 'it stops')).toHaveLength(1);
});

test('the dates that are asked for', () => {
  const symbol = infoOf('A');
  const days = (from: number, to: number, now = NOW) => {
    const { needed, asked } = rangesOf({ bars, symbol, interval: '1D' }, from, to, now);
    return [needed, asked].map((ranges) => ranges.map(({ from, to }) => [from / DAY, to / DAY]));
  };
  // With the bar before it, because what came after that one stands at the first one. And a screen more, with a day to spare.
  // The last bar ends on day 200, and the next 30 days are for the list, also for who looks back.
  const coming = [200, 230];
  expect(days(100, 109)).toEqual([
    [[99, 110], coming],
    [
      [88, 122],
      [199, 232],
    ],
  ]);
  expect(days(0, 9)).toEqual([
    [[0, 10], coming],
    [
      [-1, 22],
      [199, 232],
    ],
  ]);
  expect(days(190, 199)).toEqual([[[189, 230], coming], [[178, 232]]]);
  // What is next to each other is one range.
  expect(days(176, 185)[1]).toEqual([
    [164, 198],
    [199, 232],
  ]);
  expect(days(177, 186)[1]).toEqual([[165, 232]]);
  // Two and a half days after the last bar the 30 days of the list still count from now.
  expect(days(190, 199, 202.5 * DAY)).toEqual([
    [
      [189, 232.5],
      [200, 232.5],
    ],
    [[178, 234]],
  ]);
  expect(days(100, 109, 202.5 * DAY)[1]).toEqual([
    [88, 122],
    [199, 234],
  ]);
  // Thirty days after the last bar one can still come. Later nobody asks for the time between.
  expect(days(190, 199, 230 * DAY)[1]).toEqual([[178, 262]]);
  expect(days(190, 199, 230.5 * DAY)).toEqual([
    [
      [189, 200],
      [230.5, 260.5],
    ],
    [
      [178, 202],
      [229, 262],
    ],
  ]);
  // Whole days at the exchange.
  const hours = Array.from({ length: 24 }, (_, i) => bar(Date.parse('2026-03-06T00:00Z') + i * 3_600_000));
  const {
    asked: [asked],
  } = rangesOf(
    { bars: hours, symbol: { ...symbol, timezone: 'America/New_York' }, interval: '1h' },
    6,
    10,
    Date.parse('2026-03-06T23:30Z'),
  );
  expect(new Date(asked!.from).toISOString()).toBe('2026-03-04T05:00:00.000Z');
  expect(new Date(asked!.to).toISOString()).toBe('2026-04-07T04:00:00.000Z');
});

test('what is coming stays in the list for who looks back, and nobody is asked for what is between', async () => {
  const { feeds, load, frame, sourceOf } = setup();
  const tomorrow = news(200 * DAY);
  const { source, requests } = sourceOf('it', [news(55 * DAY), news(120 * DAY), tomorrow]);
  const days = () => requests.splice(0).map(({ from, to }) => [from / DAY, to / DAY]);
  const model = new EventModel();
  model.setBars({ bars, symbol: infoOf('AAPL'), interval: '1D', complete: true });
  model.setKinds(KINDS, []);
  const listed = (from: number, to: number) => {
    model.setEvents(feeds.now.events);
    return entriesOf(model.index, { from, to }, NOW).map(({ section, placed }) => [section, placed.event.id]);
  };
  const upcoming = ['upcoming', tomorrow.id];
  feeds.setSource(source, KINDS, true);
  await load('AAPL');
  expect([days(), listed(180, 199)]).toEqual([[[158, 232]], [upcoming]]);
  await frame(50, 59);
  // The days that come are known already.
  expect(days()).toEqual([[38, 72]]);
  expect(feeds.now.events).toHaveLength(2);
  expect(listed(50, 59)).toEqual([['view', `news-${55 * DAY}`], upcoming]);
  // All of it is known, and at the newest bars it is one request again.
  await frame(48, 57);
  expect(days()).toEqual([]);
  await frame(180, 199);
  expect([days(), listed(180, 199)]).toEqual([[[158, 232]], [upcoming]]);
});

test('of a symbol that is gone the list has no years of events that wait for a bar', async () => {
  const now = NOW + 5 * 365 * DAY;
  const all = Array.from({ length: 2100 }, (_, day) => news(day * DAY));
  const { feeds, load } = setup(now);
  const { source, requests } = asked(all);
  feeds.setSource(source, KINDS, true);
  await load('AAPL');
  expect(Math.max(...requests.map(({ from, to }) => to - from))).toBeLessThan(100 * DAY);
  const model = new EventModel();
  model.setBars({ bars, symbol: infoOf('AAPL'), interval: '1D', complete: true });
  model.setKinds(KINDS, []);
  model.setEvents(feeds.now.events);
  const count = (section: string) =>
    entriesOf(model.index, { from: 180, to: 199 }, now).filter((each) => each.section === section).length;
  // At the two edges a day to spare is asked for.
  expect([count('view'), count('waiting'), count('upcoming')]).toEqual([20, 4, 30]);
});

test('Try again asks the source again, and with a list the page is only drawn again', async () => {
  const { feeds, load, log, changed, sourceOf } = setup();
  feeds.setSource(sourceOf('it').source, KINDS, true);
  await load('A');
  feeds.reload();
  await settle();
  expect(log).toEqual(['it watches A', 'it asked for A', 'it stops', 'it watches A', 'it asked for A']);
  feeds.setSource([trade(0)], KINDS, true);
  changed.mockClear();
  feeds.reload();
  expect(changed).toHaveBeenCalledTimes(1);
});

test('an answer is told to the page, and one for a source that is not asked any more is not', async () => {
  const { feeds, load, changed } = setup();
  const answers: ((events: readonly ChartEvent[]) => void)[] = [];
  const source: EventSource = { getEvents: () => new Promise((resolve) => void answers.push(resolve)) };
  feeds.setSource(source, KINDS, true);
  await load('A');
  changed.mockClear();
  answers[0]!([trade(190 * DAY, { symbolId: 'A' })]);
  await settle();
  expect(changed).toHaveBeenCalledTimes(1);
  expect(feeds.now.events).toHaveLength(1);
  feeds.setSource({ ...source }, KINDS, true);
  await load('A');
  feeds.setSource([], KINDS, true);
  changed.mockClear();
  answers[1]!([trade(190 * DAY, { symbolId: 'A' })]);
  await settle();
  expect(changed).not.toHaveBeenCalled();
  expect(feeds.now.events).toEqual([]);
});

test('while the chart shows something else than its bars there are no events', async () => {
  const { feeds, load, stateOf, frame } = setup();
  const list = [trade(0)];
  feeds.setSource(list, KINDS, true);
  await load('A');
  for (const [id, status, interval] of [
    ['B', 'ready', '1D'],
    ['A', 'ready', '1W'],
    ['A', 'failed', '1D'],
  ] as const) {
    feeds.setState(stateOf(id, status, interval));
    expect(feeds.now.events).toEqual([]);
  }
  feeds.setState(stateOf('A', 'ready', '1D'));
  expect(feeds.now.events).toEqual(list);
  feeds.setChart({ bars: [], symbol: infoOf('A'), interval: '1D', complete: true });
  expect(feeds.now.events).toEqual([]);
  feeds.setChart({ bars, symbol: infoOf('A'), interval: '1D', complete: true });
  feeds.end();
  await frame();
  expect(feeds.now.events).toEqual([]);
});

test('a reload of the same symbol ends its question, and the next frame begins anew', async () => {
  const { feeds, load, frame, log, sourceOf, reloadSymbol } = setup();
  feeds.setSource(sourceOf('it').source, KINDS, true);
  await load('A');
  reloadSymbol();
  expect(log.at(-1)).toBe('it stops');
  // Nothing is asked for a chart that is on its way out.
  await frame();
  expect(log.filter((each) => each.includes('asked'))).toHaveLength(1);
  await load('A');
  expect(log.slice(3)).toEqual(['it watches A', 'it asked for A']);
});

test('a source that was replaced waits no longer for the end of the symbol', async () => {
  const { feeds, load, frame, sourceOf, waiting, log, reloadSymbol } = setup();
  await load('A');
  for (const name of ['ann', 'bob', 'cleo']) {
    feeds.setSource(sourceOf(name).source, KINDS, true);
    await frame();
    expect(waiting()).toBe(1);
  }
  reloadSymbol();
  expect([log.filter((each) => each.endsWith('stops')), waiting()]).toEqual([
    ['ann stops', 'bob stops', 'cleo stops'],
    0,
  ]);
  await load('A');
  feeds.setSource([], KINDS, true);
  expect(waiting()).toBe(0);
});

test('a frame without a bar in sight asks nothing', async () => {
  const { feeds, load, frame, sourceOf } = setup();
  const { source, requests } = sourceOf('it');
  await load('A');
  feeds.setSource(source, KINDS, true);
  await frame(5, 4);
  expect(requests).toEqual([]);
  await frame(199, 199);
  expect(requests).toHaveLength(1);
});

test('the old source stays silent with another datafeed, and that is told once until it is right again', async () => {
  const { feeds, load, frame, errors, log, sourceOf, setDatafeed } = setup();
  const { source } = sourceOf('it');
  feeds.setSource(source, KINDS, true);
  await load('A');
  setDatafeed('second');
  await load('A');
  // An update of something else gives no source.
  feeds.setSource(source, KINDS, false);
  await frame();
  expect(log.filter((each) => each.includes('asked'))).toHaveLength(1);
  expect(errors).toHaveLength(1);
  feeds.setSource(source, KINDS, true);
  await frame();
  expect(log.filter((each) => each.includes('asked'))).toHaveLength(2);
  setDatafeed('third');
  await frame();
  expect(errors).toHaveLength(2);
});
