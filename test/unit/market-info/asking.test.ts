// When a source is asked, and what of its answers counts: a "market open" that is old or of another moment costs a trader money.
import { expect, test } from 'vitest';
import { askAbout, type Asking } from '../../../src/market-info/asking.ts';
import type { MarketInfo, MarketSource } from '../../../src/market-info/types.ts';
import { FakeClock } from '../../helpers/fake-clock.ts';

const settled = () => new Promise((resolve) => setImmediate(resolve));

function setup({
  again = 0,
  changed = () => {},
  ...source
}: { again?: number; changed?: () => void } & Partial<MarketSource> = {}) {
  const clock = new FakeClock();
  const asked: { signal: AbortSignal; answer(info: unknown): Promise<unknown>; fail(): Promise<unknown> }[] = [];
  const errors: string[] = [];
  let look: (woke?: boolean) => void = () => {};
  const life = { hidden: false, watch: (listener: typeof look) => ((look = listener), () => void (look = () => {})) };
  const info: MarketSource['info'] = (_, signal) =>
    new Promise((resolve, reject) => {
      asked.push({
        signal,
        answer: (value) => (resolve(value as MarketInfo), settled()),
        fail: () => (reject(new Error('503')), settled()),
      });
    });
  const asking: Asking = askAbout({
    source: { info, ...source },
    symbolId: 'ACME',
    again,
    isAnyLink: false,
    clock,
    life,
    report: (error) => void errors.push((error as Error).message),
    changed,
  });
  const see = (isSeen: boolean, woke?: boolean) => {
    life.hidden = !isSeen;
    look(woke);
    return settled();
  };
  const pass = (milliseconds: number) => (clock.advance(milliseconds), settled());
  return { asking, asked, clock, errors, see, pass };
}

test('a page that looks at the tab again and again asks once after a failure, and no more once it has an answer', async () => {
  const { asked, pass, see } = setup();
  await settled();
  await asked[0]!.fail();
  await see(false);
  await pass(30_000);
  expect(asked).toHaveLength(1);
  await see(true);
  await asked[1]!.answer({});
  for (let i = 0; i < 3; i++) {
    await see(false);
    await see(true);
  }
  expect(asked).toHaveLength(2);
});

test('a chart that is taken away while `watch` begins anew still ends what that call gives back, and asks nothing', async () => {
  let isEnding = false;
  const ended: number[] = [];
  let calls = 0;
  const { asking, asked, clock } = setup({
    changed() {
      if (!isEnding) {
        return;
      }
      isEnding = false;
      asking.end();
    },
    watch: (_, tell) => {
      const own = ++calls;
      tell({ status: null });
      return () => void ended.push(own);
    },
  });
  await settled();
  isEnding = true;
  asking.restart();
  await settled();
  expect([ended, asked.length, clock.waiting]).toEqual([[1, 2], 1, 0]);
});

test('an answer counts as of now until the next one is due and has had its time', async () => {
  const { asking, asked, clock, see } = setup({ again: 10_000 });
  await settled();
  expect([asking.isFresh, asking.isStatusFresh]).toEqual([false, false]);
  await asked[0]!.answer({ status: null });
  expect([asking.isFresh, asking.isStatusFresh]).toEqual([true, true]);
  // Nothing is asked while nobody looks.
  await see(false);
  clock.advance(40_000);
  expect([asking.isFresh, asking.isStatusFresh]).toEqual([true, true]);
  clock.advance(1);
  expect([asking.isFresh, asking.isStatusFresh]).toEqual([false, false]);
});

test('one that is never asked again by the clock does not get old', async () => {
  const { asking, asked, clock, see } = setup();
  await settled();
  await asked[0]!.answer({});
  await see(false);
  clock.advance(86_400_000);
  expect(asking.isFresh).toBe(true);
  expect(asked).toHaveLength(1);
});

test('a status that was told is of now without an answer, until the connection is lost', async () => {
  let [tell, lost] = [(_: MarketInfo) => {}, () => {}];
  const { asking, asked } = setup({ watch: (_, ...given) => (([tell, lost] = given), () => {}) });
  await settled();
  tell({ exchange: 'Northgate' });
  expect(asking.isStatusFresh).toBe(false);
  tell({ status: null });
  expect([asking.isStatusFresh, asking.isFresh]).toEqual([true, false]);
  lost();
  expect(asking.isStatusFresh).toBe(false);
  await asked[0]!.answer({ exchange: 'Southgate' });
  // The answer is newer than what was told before it. Whether the market was halted since then nobody knows.
  expect([asking.info, asking.isFresh, asking.isStatusFresh]).toEqual([
    { exchange: 'Northgate', status: null },
    false,
    false,
  ]);
});

test('null in a later answer takes back what was told, and what is missing or wrong in it does not', async () => {
  let tell = (_: MarketInfo) => {};
  const { asking, asked } = setup({ watch: (_, given) => ((tell = given), () => {}) });
  await settled();
  tell({ exchange: 'Told', kind: 'Told', base: 'Told', description: 'Told' });
  asking.restart();
  await settled();
  await asked[1]!.answer({ exchange: null, kind: 5, description: 'New' });
  expect(asking.info).toEqual({ exchange: undefined, kind: 'Told', base: 'Told', description: 'New' });
});

test('"Retry" waits again at once, and the question before it says nothing any more', async () => {
  const { asking, asked, errors, pass } = setup();
  await settled();
  await asked[0]!.fail();
  expect(asking.answer).toBe('failed');
  asking.restart();
  expect(asking.answer).toBe('waiting');
  await settled();
  await pass(20_000);
  asking.restart();
  await settled();
  expect(asked.map(({ signal }) => signal.aborted)).toEqual([true, true, false]);
  await asked[1]!.answer({ exchange: 'Late' });
  // The limit of the question before does not end this one.
  await pass(29_999);
  expect([asking.answer, asking.info, asked.length]).toEqual(['waiting', null, 3]);
  await asked[2]!.answer({ exchange: 'Here' });
  expect([asking.answer, asking.info]).toEqual(['here', { exchange: 'Here' }]);
  expect(errors).toEqual(['"info" of the source failed for "ACME": 503']);
});

test('what a watch of before tells after "Retry" does not count, nor that it is lost', async () => {
  const watches: { tell(info: MarketInfo): void; lost(): void }[] = [];
  const { asking, asked } = setup({ watch: (_, tell, lost) => (watches.push({ tell, lost }), () => {}) });
  await settled();
  asking.restart();
  await settled();
  await asked[1]!.answer({ status: null });
  watches[0]!.tell({ status: { state: 'halted' } });
  watches[0]!.lost();
  expect([asking.info, asking.isFresh]).toEqual([{ status: null }, true]);
  watches[1]!.lost();
  expect(asking.isFresh).toBe(false);
});

test('a `watch` that throws has told nothing, so "open" stays in doubt, and one whose end throws is told', async () => {
  const boom = () => {
    throw new Error('no socket');
  };
  const { asking, asked } = setup({ watch: boom });
  await settled();
  await asked[0]!.answer({ status: null });
  expect(asking.isFresh).toBe(false);
  const other = setup({ watch: () => boom });
  other.asking.end();
  expect(other.errors).toEqual(['the end of "watch" of the source threw for "ACME": no socket']);
  const nothing = setup({ watch: (() => undefined) as never });
  nothing.asking.end();
  expect(nothing.errors).toEqual([]);
});

test('after the end nothing is asked, told or waited for', async () => {
  let [calls, tell] = [0, (_: MarketInfo) => {}];
  const { asking, asked, clock, errors } = setup({
    again: 1000,
    changed: () => calls++,
    watch: (_, given) => ((tell = given), () => {}),
  });
  await settled();
  asking.end();
  const before = calls;
  tell({ status: null });
  await asked[0]!.fail();
  clock.advance(60_000);
  await settled();
  expect([asked.length, asked[0]!.signal.aborted, calls, errors, clock.waiting]).toEqual([1, true, before, [], 0]);
});

test('waiting for more than a second is told once, and an answer in time is not slow', async () => {
  let calls = 0;
  const { asking, asked, clock } = setup({ changed: () => calls++ });
  await settled();
  clock.advance(999);
  expect([asking.isSlow, calls]).toEqual([false, 0]);
  clock.advance(1);
  expect([asking.isSlow, calls]).toEqual([true, 1]);
  await asked[0]!.answer({});
  expect(asking.isSlow).toBe(false);
  const fast = setup();
  await settled();
  await fast.asked[0]!.answer({});
  fast.clock.advance(1000);
  expect(fast.asking.isSlow).toBe(false);
});

test('a computer that slept is asked again also if the tab was seen all the time', async () => {
  const { asking, asked, see } = setup();
  await settled();
  await asked[0]!.answer({ status: null });
  await see(true);
  expect(asked).toHaveLength(1);
  await see(true, true);
  expect([asked.length, asking.isFresh]).toEqual([2, false]);
});
