import { expect, test, vi } from 'vitest';
import { listOf, type SourceList } from '../../../src/alerts/source.ts';
import type { AlertList, AlertSource } from '../../../src/alerts/types.ts';
import { alertAt, settle } from '../../helpers/some-alerts.ts';
import { FakeClock } from '../../helpers/fake-clock.ts';

/** A source that a test answers, and what the chart hears of it. */
async function setup({
  watch = true,
  during = () => {},
  end = 'stop',
  isEnded = false,
}: { watch?: boolean; during?: (list: SourceList) => void; end?: unknown; isEnded?: boolean } = {}) {
  const clock = new FakeClock();
  const asked: { signal: AbortSignal; answer(list: unknown): Promise<void>; fail(cause: unknown): Promise<void> }[] =
    [];
  const log: string[] = [];
  const errors: string[] = [];
  const took: number[] = [];
  let [changed, lost] = [() => {}, () => {}];
  /** What each `watch` was given. */
  const heard: [() => void, () => void][] = [];
  const source: AlertSource = {
    getAlerts(signal) {
      log.push('ask');
      return new Promise((resolve, reject) => {
        const then = async (act: () => void) => {
          act();
          await settle();
        };
        asked.push({
          signal,
          answer: (list) => then(() => resolve(list as AlertList)),
          fail: (cause) => then(() => reject(cause)),
        });
      });
    },
    ...(watch && {
      watch(...given: [() => void, () => void]) {
        log.push('watch');
        [changed, lost] = given;
        heard.push(given);
        changed(); // as every `watch` of ours
        during(list);
        return end === 'stop' ? () => void log.push('stop') : (end as () => void);
      },
    }),
  };
  const shown = vi.fn<() => void>();
  const list: SourceList = listOf({
    source,
    clock,
    report: (error) => void errors.push((error as Error).message),
    changed: shown,
    took: () => void took.push(list.alerts.length),
  });
  const pass = async (milliseconds: number) => {
    clock.advance(milliseconds);
    await settle();
  };
  if (isEnded) {
    list.end();
  }
  await pass(0);
  const ids = () => list.alerts.map(({ id }) => id);
  return {
    list,
    clock,
    asked,
    log,
    errors,
    took,
    shown,
    heard,
    pass,
    ids,
    push: async () => (changed(), settle()),
    lose: () => lost(),
  };
}

test('it watches first and asks once, also if the watch calls at once', async () => {
  const { log, asked, list, ids, took } = await setup();
  expect(log).toEqual(['watch', 'ask']);
  expect(list.state).toBe('loading');
  await asked[0]!.answer({ alerts: [alertAt(103)] });
  expect([list.state, ids(), took]).toEqual(['ready', ['at-103'], [1]]);
  expect(log).toHaveLength(2);
});

test('several changes during a question are one more question, and one that is missing in the answer is gone', async () => {
  const { asked, push, ids } = await setup();
  for (let i = 0; i < 3; i++) {
    await push();
  }
  expect(asked).toHaveLength(1);
  await asked[0]!.answer({ alerts: [alertAt(1), alertAt(2)] });
  expect(asked).toHaveLength(2);
  await asked[1]!.answer({ alerts: [alertAt(2)] });
  expect([ids(), asked.length]).toEqual([['at-2'], 2]);
});

test('with revisions an older list never replaces a newer one', async () => {
  const { asked, push, ids, list } = await setup();
  await asked[0]!.answer({ rev: 7, alerts: [alertAt(1)] });
  expect(list.take({ rev: 8, alerts: [alertAt(1), alertAt(2)] }, list.begin())).toBe(true);
  await push();
  await asked[1]!.answer({ rev: 7, alerts: [alertAt(1)] });
  expect([ids(), list.state]).toEqual([['at-1', 'at-2'], 'ready']);
  // It does not ask a slow copy of the server at once.
  expect(asked).toHaveLength(2);
});

test('without revisions a list that was asked for before something was written is asked for again', async () => {
  const { asked, push, ids, list } = await setup();
  await asked[0]!.answer({ alerts: [] });
  await push();
  list.wrote();
  await asked[1]!.answer({ alerts: [alertAt(9)] });
  expect(ids()).toEqual([]);
  expect(asked).toHaveLength(3);
  await asked[2]!.answer({ alerts: [alertAt(3)] });
  expect(ids()).toEqual(['at-3']);
});

test('without a watch it asks every 15 seconds, and with one never by itself', async () => {
  const [polled, watched] = [await setup({ watch: false }), await setup()];
  for (const { asked, pass } of [polled, watched]) {
    await asked[0]!.answer({ alerts: [] });
    await pass(14_999);
    expect(asked).toHaveLength(1);
    await pass(1);
  }
  expect([polled.asked.length, watched.asked.length, polled.errors]).toEqual([2, 1, []]);
});

test('after a lost connection it asks every 15 seconds, and watches again each time', async () => {
  const { asked, lose, pass, log, list } = await setup();
  await asked[0]!.answer({ alerts: [] });
  lose();
  lose();
  expect(list.state).toBe('ready');
  await pass(15_000);
  expect(log).toEqual(['watch', 'ask', 'stop', 'watch', 'ask']);
  await asked[1]!.answer({ alerts: [] });
  await pass(60_000);
  expect(asked).toHaveLength(2);
});

test('a failed question keeps the last list, is reported once, and is asked again', async () => {
  const { asked, push, ids, errors, list, pass } = await setup();
  await asked[0]!.answer({ alerts: [alertAt(1)] });
  await push();
  await asked[1]!.fail(new Error('down'));
  expect([list.state, ids()]).toEqual(['failed', ['at-1']]);
  await pass(15_000);
  await asked[2]!.answer({ alerts: 'none' });
  expect([list.state, errors]).toEqual(['failed', ['"getAlerts" of the source failed: down']]);
  await pass(15_000);
  await asked[3]!.answer({ alerts: [] });
  expect([list.state, ids()]).toEqual(['ready', []]);
});

test('a word after 1 second, and a failure after 30', async () => {
  const { asked, pass, list, errors } = await setup();
  await pass(999);
  expect(list.isSlow).toBe(false);
  await pass(1);
  expect(list.isSlow).toBe(true);
  await pass(29_000);
  expect([list.state, list.isSlow, asked[0]!.signal.aborted]).toEqual(['failed', false, true]);
  expect(errors).toEqual(['"getAlerts" of the source failed: no answer within 30 seconds']);
  await asked[0]!.answer({ alerts: [alertAt(1)] });
  expect(list.alerts).toEqual([]);
});

test('after the end nothing counts, and each watch is ended once, also when it ends inside of itself', async () => {
  const { asked, log, ids, clock, list, push, shown } = await setup();
  list.end();
  list.end();
  const calls = shown.mock.calls.length;
  await asked[0]!.answer({ alerts: [alertAt(1)] });
  await push();
  expect([ids(), log, clock.waiting, asked[0]!.signal.aborted, shown.mock.calls.length]).toEqual([
    [],
    ['watch', 'ask', 'stop'],
    0,
    true,
    calls,
  ]);
  const inside = await setup({ during: (own) => own.end() });
  expect([inside.log, inside.clock.waiting]).toEqual([['watch', 'stop'], 0]);
});

test('"Retry" ends the watch, begins it again and asks', async () => {
  const { asked, log, list } = await setup();
  await asked[0]!.answer({ alerts: [] });
  list.retry();
  await settle();
  expect(log).toEqual(['watch', 'ask', 'stop', 'watch', 'ask']);
});

test('without revisions an answer to an older question never replaces a newer list', async () => {
  const { asked, push, ids, list } = await setup();
  await asked[0]!.answer({ alerts: [] });
  const begun = list.begin();
  await push();
  await asked[1]!.answer({ alerts: [alertAt(2)] });
  expect([list.take({ alerts: [alertAt(1)] }, begun), ids()]).toEqual([false, ['at-2']]);
});

test('a list that is behind is asked for again also with a watch, and a source that counts anew is believed after a while', async () => {
  const { asked, push, ids, pass, errors, log } = await setup();
  await asked[0]!.answer({ rev: 7, alerts: [alertAt(1)] });
  await push();
  for (let i = 1; i <= 4; i++) {
    await asked[i]!.answer({ rev: i, alerts: [alertAt(2)] });
    expect([ids(), errors]).toEqual([['at-1'], []]);
    await pass(15_000);
  }
  await asked[5]!.answer({ rev: 5, alerts: [alertAt(2)] });
  expect([ids(), errors]).toEqual([['at-2'], [expect.stringContaining('has gone back')]]);
  await pass(60_000);
  expect(asked).toHaveLength(6);
  expect(log.filter((each) => each === 'watch')).toHaveLength(1);
});

test('a list with the same revision counts, a lower one does not, and one that has lost its revision goes by the question', async () => {
  const { asked, ids, list } = await setup();
  const before = list.begin();
  await asked[0]!.answer({ rev: 7, alerts: [alertAt(1)] });
  const late = list.begin();
  expect([list.take({ rev: 7, alerts: [alertAt(2)] }, late), ids()]).toEqual([true, ['at-2']]);
  expect([list.take({ rev: 6, alerts: [alertAt(3)] }, list.begin()), ids()]).toEqual([false, ['at-2']]);
  expect([list.take({ alerts: [alertAt(4)] }, before), ids()]).toEqual([false, ['at-2']]);
  expect([list.take({ alerts: [alertAt(4)] }, list.begin()), ids()]).toEqual([true, ['at-4']]);
});

test('who asks for the list by hand waits 15 seconds from then on for the next question', async () => {
  const { asked, list, pass } = await setup({ watch: false });
  await asked[0]!.answer({ alerts: [] });
  await pass(14_000);
  list.read();
  await pass(1000);
  await asked[1]!.answer({ alerts: [] });
  await pass(14_999);
  expect(asked).toHaveLength(2);
  await pass(1);
  expect(asked).toHaveLength(3);
});

test('only the first list is said to be slow', async () => {
  const { asked, push, pass, list, shown } = await setup();
  await pass(1000);
  expect([list.isSlow, shown.mock.calls.length]).toEqual([true, 1]);
  await asked[0]!.answer({ alerts: [] });
  await push();
  await pass(5000);
  expect([list.isSlow, shown.mock.calls.length]).toEqual([false, 2]);
});

test('a question that fails after the end is told to nobody', async () => {
  const { asked, list, errors, clock, shown } = await setup();
  list.end();
  await asked[0]!.fail(new Error('down'));
  expect([errors, clock.waiting, shown.mock.calls.length]).toEqual([[], 0, 0]);
});

test('an end leaves no timer, neither before the first question nor between two', async () => {
  const early = await setup({ isEnded: true });
  expect([early.log, early.clock.waiting]).toEqual([[], 0]);
  const { asked, list, clock } = await setup({ watch: false });
  await asked[0]!.answer({ alerts: [] });
  expect(clock.waiting).toBe(1);
  list.end();
  expect(clock.waiting).toBe(0);
});

test('who ends all of it on hearing of a list hears nothing more', async () => {
  const each = await setup({ watch: false });
  each.took.push = () => (each.list.end(), 1);
  await each.asked[0]!.answer({ alerts: [] });
  expect([each.clock.waiting, each.shown.mock.calls.length, each.errors]).toEqual([0, 0, []]);
});

test('a watch that was ended by "Retry" is not listened to any more', async () => {
  const { asked, heard, list } = await setup();
  await asked[0]!.answer({ alerts: [] });
  list.retry();
  await settle();
  await asked[1]!.answer({ alerts: [] });
  heard[0]![0]();
  heard[0]![1]();
  await settle();
  expect(asked).toHaveLength(2);
  heard[1]![0]();
  await settle();
  expect(asked).toHaveLength(3);
});

test('a connection that is lost twice is asked for 15 seconds after the first time', async () => {
  const { asked, lose, pass } = await setup();
  await asked[0]!.answer({ alerts: [] });
  lose();
  await pass(10_000);
  lose();
  await pass(5000);
  expect(asked).toHaveLength(2);
});

test('a connection that is lost during a question is no second question at once', async () => {
  const { asked, lose, pass } = await setup();
  lose();
  await pass(15_000);
  await asked[0]!.answer({ alerts: [] });
  expect(asked).toHaveLength(1);
  await pass(15_000);
  expect(asked).toHaveLength(2);
});

test('a watch that throws is told once, and the list is asked for every 15 seconds', async () => {
  const { asked, errors, log, pass, list, ids } = await setup({
    during: () => {
      throw new Error('no socket');
    },
  });
  await asked[0]!.answer({ alerts: [alertAt(1)] });
  expect([list.state, ids(), errors]).toEqual(['ready', ['at-1'], ['"watch" of the source threw: no socket']]);
  await pass(15_000);
  expect(log).toEqual(['watch', 'ask', 'watch', 'ask']);
});

test('while the source is away a watch that throws too is told only the first time', async () => {
  let isDown = false;
  const { asked, errors, lose, pass } = await setup({
    during: () => {
      if (isDown) {
        throw new Error('no socket');
      }
    },
  });
  await asked[0]!.answer({ alerts: [] });
  isDown = true;
  lose();
  // Each question begins the watch again.
  for (let i = 1; i < 5; i++) {
    await pass(15_000);
    await asked[i]!.fail(new Error('down'));
  }
  expect(errors).toEqual(['"watch" of the source threw: no socket', '"getAlerts" of the source failed: down']);
});

test('a watch that throws after it has ended the list is told to nobody', async () => {
  const { errors, clock } = await setup({
    during: (own) => {
      own.end();
      throw new Error('no socket');
    },
  });
  expect([errors, clock.waiting]).toEqual([[], 0]);
});

test('a watch without an end is no mistake, and an end that throws is told and keeps nobody from going on', async () => {
  const without = await setup({ end: undefined });
  without.list.end();
  expect(without.errors).toEqual([]);
  const throws = await setup({
    end: () => {
      throw new Error('closed already');
    },
  });
  await throws.asked[0]!.answer({ alerts: [] });
  throws.list.retry();
  await settle();
  expect([throws.errors, throws.asked.length]).toEqual([['the end of "watch" of the source threw: closed already'], 2]);
});
