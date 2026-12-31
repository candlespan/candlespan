import { expect, test, vi } from 'vitest';
import { askSource } from '../../../src/events/source.ts';
import type { ChartEvent, EventChange, EventRequest, EventSource } from '../../../src/events/types.ts';
import { FakeClock } from '../../helpers/fake-clock.ts';
import { news, trade } from '../../helpers/some-events.ts';

const KINDS = ['trade', 'news', 'earnings'];
const RANGE = { from: 1000, to: 2000 };
const settle = async () => {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve();
  }
};

/** A source that a test answers, and what the page and the chart hear of it. */
function setup({
  watch = true,
  during = () => {},
}: { watch?: boolean; during?: (feed: ReturnType<typeof askSource>) => void } = {}) {
  const clock = new FakeClock();
  const asked: {
    request: EventRequest;
    signal: AbortSignal;
    answer(events: unknown): Promise<void>;
    fail(cause: unknown): Promise<void>;
  }[] = [];
  const log: string[] = [];
  const errors: string[] = [];
  let tell!: (change: EventChange) => void;
  let lost!: () => void;
  const source: EventSource = {
    getEvents(request, signal) {
      log.push('ask');
      return new Promise((resolve, reject) => {
        const then = async (act: () => void) => {
          act();
          await settle();
        };
        asked.push({
          request,
          signal,
          answer: (events) => then(() => resolve(events as ChartEvent[])),
          fail: (cause) => then(() => reject(cause)),
        });
      });
    },
    ...(watch && {
      watch(_symbolId: string, ...given: [typeof tell, typeof lost]) {
        log.push('watch');
        [tell, lost] = given;
        during(feed);
        return () => void log.push('stop');
      },
    }),
  };
  const changed = vi.fn<() => void>();
  const feed = askSource({
    source,
    symbolId: 'AAPL',
    timezone: 'UTC',
    available: KINDS,
    clock,
    report: (error) => void errors.push((error as Error).message),
    changed,
  });
  /** As a frame wants it, and with what comes after the frame. */
  const want = async (range = RANGE, more = 0) => {
    feed.want({ from: range.from + more, to: range.to - more }, range);
    clock.advance(0);
    await settle();
  };
  const ids = () => feed.events.map(({ id }) => id).sort();
  return {
    feed,
    clock,
    asked,
    log,
    errors,
    changed,
    want,
    ids,
    tell: (change: unknown) => tell(change as EventChange),
    lose: () => lost(),
  };
}

test('it watches first and then asks, and never while a frame is drawn', async () => {
  const { feed, log, clock, asked } = setup();
  feed.want(RANGE, RANGE);
  expect(log).toEqual([]);
  clock.advance(0);
  await settle();
  expect(log).toEqual(['watch', 'ask']);
  expect(asked[0]!.request).toEqual({ symbolId: 'AAPL', available: KINDS, ...RANGE });
});

test('the first moment of a range counts, and the end does not', async () => {
  const { want, asked, ids, errors } = setup();
  await want();
  await asked[0]!.answer([999, 1000, 1999, 2000].map((time) => trade(time)));
  expect(ids()).toEqual(['trade-1000', 'trade-1999']);
  // A source that counts its end has done nothing that would show something wrong.
  expect(errors).toEqual([]);
});

test('a hundred ticks and a move inside of what is known ask nothing', async () => {
  const { want, asked } = setup();
  await want(RANGE, 300);
  await asked[0]!.answer([]);
  for (let i = 0; i < 100; i++) {
    await want(RANGE, 300);
  }
  await want(RANGE, 0);
  expect(asked).toHaveLength(1);
});

test('another range clears the marks and ends the old question, and moves within 100 ms are one question', async () => {
  const { feed, want, asked, clock, ids } = setup();
  await want();
  await asked[0]!.answer([trade(1000)]);
  clock.advance(50);
  await want({ from: 5000, to: 6000 });
  expect(feed).toMatchObject({ state: 'waiting', events: [] });
  await want({ from: 6000, to: 7000 });
  await want({ from: 7000, to: 8000 });
  clock.advance(50);
  await settle();
  expect(asked.map(({ request }) => request.from)).toEqual([1000, 7000]);
  clock.advance(200);
  await want({ from: 8000, to: 9000 });
  expect(asked[1]!.signal.aborted).toBe(true);
  await asked[2]!.answer([trade(8000)]);
  await asked[1]!.answer([trade(7000)]);
  expect(ids()).toEqual(['trade-8000']);
});

test('what is told while a question waits counts over its answer, and the next answer counts over that', async () => {
  const { feed, want, asked, tell, ids, clock } = setup();
  // Nothing is asked yet: the answer will have it.
  clock.advance(0);
  tell({ changed: [trade(1001)] });
  await want();
  tell({ changed: [trade(1002)], removed: ['trade-1003'] });
  expect(feed.events).toEqual([]);
  await asked[0]!.answer([trade(1003), trade(1004)]);
  expect(ids()).toEqual(['trade-1002', 'trade-1004']);
  tell({ changed: [trade(1005)] });
  tell({ removed: ['trade-1004'] });
  expect(ids()).toEqual(['trade-1002', 'trade-1005']);
  feed.retry();
  await settle();
  await asked[1]!.answer([trade(1003)]);
  expect(ids()).toEqual(['trade-1003']);
});

test('a corrected one changes, leaves with another date, and nothing outside of the range is kept', async () => {
  const { feed, want, asked, tell, ids } = setup();
  await want();
  await asked[0]!.answer([trade(1000), trade(1001)]);
  tell({ changed: [trade(1000, { price: 7 })] });
  expect(feed.events.find(({ id }) => id === 'trade-1000')).toMatchObject({ price: 7 });
  tell({ changed: [trade(9000, { id: 'trade-1000' }), trade(9999)] });
  expect(ids()).toEqual(['trade-1001']);
});

test('a wrong one that is told costs only itself, and a wrong answer costs all of it', async () => {
  const { feed, want, asked, tell, ids, errors } = setup();
  await want();
  await asked[0]!.answer([]);
  tell({ changed: [trade(1000, { price: NaN }), trade(1001)], removed: [7] });
  expect(ids()).toEqual(['trade-1001']);
  expect(errors).toEqual([
    '"tell" of the source got something that cannot be shown for "AAPL": "price" must be a number',
    '"tell" of the source got something that cannot be shown for "AAPL": an id is a text, got 7',
  ]);
  tell(null);
  expect(errors[2]).toContain('expected { changed, removed } with lists');
  feed.retry();
  await settle();
  await asked[1]!.answer([trade(1001), trade(1002, { symbolId: 'MSFT' })]);
  expect(feed).toMatchObject({ state: 'failed', events: [] });
  expect(errors[3]).toBe(
    '"getEvents" of the source failed for "AAPL": its answer[1]: it is about "MSFT", and "AAPL" was asked for',
  );
});

test.each<[string, unknown]>([
  ['the same id twice', [trade(1000), trade(1000)]],
  ['another kind', [news(1000, { kind: 'rating' as 'news' })]],
  ['no list', { events: [] }],
])('an answer with %s is none', async (_, answer) => {
  const { feed, want, asked, errors } = setup();
  await want();
  await asked[0]!.answer(answer);
  expect(feed.state).toBe('failed');
  expect(errors).toHaveLength(1);
});

test('a failure stays until Retry, whatever is drawn, and another range asks again', async () => {
  const { feed, want, asked, log, clock } = setup();
  await want();
  await asked[0]!.fail(new Error('503'));
  for (let i = 0; i < 5; i++) {
    await want();
  }
  clock.advance(60_000);
  expect(asked).toHaveLength(1);
  feed.retry();
  await settle();
  expect(log).toEqual(['watch', 'ask', 'stop', 'watch', 'ask']);
  await asked[1]!.answer([trade(1000)]);
  expect(feed).toMatchObject({ state: 'here', events: [trade(1000)] });
});

test('it is slow after a second, and has failed after thirty', async () => {
  const { feed, want, asked, clock, errors, changed } = setup();
  await want();
  clock.advance(999);
  expect(feed.isSlow).toBe(false);
  changed.mockClear();
  clock.advance(1);
  expect(feed.isSlow).toBe(true);
  expect(changed).toHaveBeenCalledTimes(1);
  clock.advance(29_000);
  expect(feed).toMatchObject({ state: 'failed', isSlow: false });
  expect(asked[0]!.signal.aborted).toBe(true);
  expect(errors).toEqual(['"getEvents" of the source failed for "AAPL": no answer within 30 seconds']);
  await asked[0]!.answer([trade(1000)]);
  expect(feed.events).toEqual([]);
  expect(clock.waiting).toBe(0);
});

test('a lost connection keeps what is known, and Retry watches and asks again', async () => {
  const { feed, want, asked, lose, ids, log } = setup();
  await want();
  await asked[0]!.answer([trade(1000)]);
  lose();
  expect(feed).toMatchObject({ isLost: true, state: 'here' });
  expect(ids()).toEqual(['trade-1000']);
  feed.retry();
  expect(feed.isLost).toBe(false);
  expect(log.filter((each) => each === 'stop')).toHaveLength(1);
});

test('after the end nothing counts, all is stopped once, and nobody hears of a late failure', async () => {
  const { feed, want, asked, tell, lose, log, errors, clock, changed } = setup();
  await want();
  feed.end();
  feed.end();
  changed.mockClear();
  tell({ changed: [trade(1000)] });
  lose();
  await asked[0]!.fail(new Error('late'));
  feed.retry();
  await want({ from: 5000, to: 6000 });
  expect(feed.events).toEqual([]);
  expect([errors, clock.waiting, asked.length]).toEqual([[], 0, 1]);
  expect(changed).not.toHaveBeenCalled();
  expect(log).toEqual(['watch', 'ask', 'stop']);
});

test('it can end in the middle of the call that begins to watch, and is stopped all the same', () => {
  const { log, clock, feed } = setup({ during: (feed) => feed.end() });
  feed.want(RANGE, RANGE);
  clock.advance(1000);
  expect(log).toEqual(['watch', 'stop']);
});

test('a source without `watch`, and one that throws at once', async () => {
  const { want, asked, ids } = setup({ watch: false });
  await want();
  await asked[0]!.answer([trade(1000)]);
  expect(ids()).toEqual(['trade-1000']);
  const report = vi.fn<(error: unknown) => void>();
  const source = {
    getEvents: () => {
      throw new Error('no session');
    },
    watch: () => {
      throw new Error('no socket');
    },
  };
  const clock = new FakeClock();
  const feed = askSource({
    source,
    symbolId: 'AAPL',
    timezone: 'UTC',
    available: ['trade'],
    clock,
    report,
    changed() {},
  });
  feed.want(RANGE, RANGE);
  clock.advance(0);
  await settle();
  expect(feed).toMatchObject({ state: 'failed', isLost: true });
  expect(report.mock.calls.map(([error]) => (error as Error).message)).toEqual([
    '"watch" of the source threw for "AAPL": no socket',
    '"getEvents" of the source failed for "AAPL": no session',
  ]);
});

test('earnings without a date are in every range', async () => {
  const { want, asked, ids, tell } = setup();
  const open = (id: string) => ({ symbolId: 'AAPL', id, kind: 'earnings', time: null, period: 'Q4' });
  await want();
  await asked[0]!.answer([open('soon'), trade(2000)]);
  expect(ids()).toEqual(['soon']);
  tell({ changed: [open('later')] });
  expect(ids()).toEqual(['later', 'soon']);
});

test('the page is drawn again with each thing that it can see: waiting, an answer, a failure, news, a lost connection', async () => {
  const { feed, want, asked, tell, lose, clock, changed } = setup();
  const calls = () => {
    const { length } = changed.mock.calls;
    changed.mockClear();
    return length;
  };
  await want();
  expect(calls()).toBe(1);
  await asked[0]!.answer([trade(1000)]);
  expect(calls()).toBe(1);
  tell({ changed: [trade(1001)] });
  expect(calls()).toBe(1);
  lose();
  lose();
  expect(calls()).toBe(1);
  clock.advance(200);
  // The marks of the old range go, and then the new one waits.
  await want({ from: 5000, to: 6000 });
  expect(calls()).toBe(2);
  // It is in the answer that comes, and until then nothing of it can be seen.
  tell({ changed: [trade(5001)] });
  expect(calls()).toBe(0);
  await asked[1]!.fail(new Error('503'));
  expect(calls()).toBe(1);
  expect(feed.isLost).toBe(true);
});

test('an answer that came late is not slow any more, and neither is the next question', async () => {
  const { feed, want, asked, clock, errors } = setup();
  await want();
  clock.advance(1000);
  await asked[0]!.answer([trade(1000)]);
  expect(feed).toMatchObject({ isSlow: false, state: 'here' });
  clock.advance(60_000);
  expect(feed).toMatchObject({ isSlow: false, state: 'here' });
  await want({ from: 5000, to: 6000 });
  clock.advance(1000);
  await want({ from: 6000, to: 7000 });
  expect(feed).toMatchObject({ isSlow: false, state: 'waiting' });
  // The limit of the question before does not end this one.
  clock.advance(29_500);
  expect(feed).toMatchObject({ isSlow: true, state: 'waiting' });
  expect(errors).toEqual([]);
});

test('moved away and back before the next question: what was asked is asked again', async () => {
  const { feed, want, asked, clock } = setup();
  await want();
  await asked[0]!.answer([trade(1000)]);
  // Back in the same moment: nothing was forgotten.
  feed.want({ from: 5000, to: 6000 }, { from: 5000, to: 6000 });
  await want();
  clock.advance(200);
  await settle();
  expect(asked).toHaveLength(1);
  expect(feed.state).toBe('here');
  await want({ from: 5000, to: 6000 });
  clock.advance(10);
  await want({ from: 6000, to: 7000 });
  await want();
  clock.advance(100);
  await settle();
  expect(asked.map(({ request }) => request.from)).toEqual([1000, 5000, 1000]);
});

test('what was told before a question and is not in its answer is gone, and what is told of another range is not shown', async () => {
  const { want, asked, tell, ids, clock } = setup();
  await want();
  await asked[0]!.answer([]);
  tell({ changed: [trade(1500)], removed: ['trade-1600'] });
  clock.advance(200);
  await want({ from: 5000, to: 6000 });
  await asked[1]!.answer([trade(5000)]);
  expect(ids()).toEqual(['trade-5000']);
  clock.advance(200);
  await want();
  await asked[2]!.answer([trade(1600)]);
  expect(ids()).toEqual(['trade-1600']);
});

test('Retry before the first frame watches and asks nothing, and one that waits for its turn is asked at once', async () => {
  const { feed, log, clock, want, asked } = setup();
  feed.retry();
  expect(log).toEqual(['watch']);
  clock.advance(0);
  await want();
  expect(asked).toHaveLength(1);
  await want({ from: 5000, to: 6000 });
  feed.retry();
  await settle();
  expect(asked.map(({ request }) => request.from)).toEqual([1000, 5000]);
});

test('ended before it began, it neither watches nor asks', async () => {
  const { feed, log, clock } = setup();
  feed.want(RANGE, RANGE);
  feed.end();
  clock.advance(60_000);
  await settle();
  expect(log).toEqual([]);
});

/** One whose `watch` is the only thing of interest. */
const watching = (watch: NonNullable<EventSource['watch']>) => {
  const [clock, errors] = [new FakeClock(), [] as string[]];
  const feed = askSource({
    source: { getEvents: () => [], watch },
    symbolId: 'AAPL',
    timezone: 'UTC',
    available: KINDS,
    clock,
    report: (error) => void errors.push((error as Error).message),
    changed() {},
  });
  clock.advance(0);
  return { feed, errors };
};

test('a `watch` that gives nothing to end it with is fine, and an end that throws is told and ends all the same', () => {
  const silent = watching((() => undefined) as never);
  silent.feed.end();
  expect(silent.errors).toEqual([]);
  const loud = watching(() => () => {
    throw new Error('socket closed');
  });
  loud.feed.end();
  expect(loud.errors).toEqual(['the end of "watch" of the source threw for "AAPL": socket closed']);
});

test('after Retry the watch of before says nothing any more', async () => {
  const lost: (() => void)[] = [];
  const { feed } = watching((_, __, lose) => (lost.push(lose), () => {}));
  feed.retry();
  lost[0]!();
  expect(feed.isLost).toBe(false);
  lost[1]!();
  expect(feed.isLost).toBe(true);
});
