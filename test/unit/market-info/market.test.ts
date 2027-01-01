import { expect, test } from 'vitest';
import { createMarket } from '../../../src/market-info/market.ts';
import type { MarketInfo, MarketSource } from '../../../src/market-info/types.ts';
import type { ChartState, SymbolInfo, TradingHours } from '../../../src/types.ts';
import { HOURS } from '../../helpers/market-days.ts';
import { FakeClock } from '../../helpers/fake-clock.ts';

const settled = () => new Promise((resolve) => setTimeout(resolve));
const OPEN = '2026-12-23T15:00Z';
const HOUR = 3_600_000;

interface Asked {
  readonly symbol: string;
  readonly signal: AbortSignal;
  answer(info: unknown): Promise<unknown>;
  fail(): Promise<unknown>;
}

function setup({
  begin = OPEN,
  watches = false,
  ...more
}: { begin?: string; watches?: boolean } & Partial<MarketSource> = {}) {
  const clock = new FakeClock();
  clock.advance(Date.parse(begin));
  const asked: Asked[] = [];
  const told: { symbol: string; tell(info: MarketInfo): void; lost(): void; ended: boolean }[] = [];
  const errors: string[] = [];
  const listeners = new Set<(woke?: boolean) => void>();
  const life = {
    hidden: false,
    watch: (listener: (woke?: boolean) => void) => (listeners.add(listener), () => void listeners.delete(listener)),
  };
  const source: MarketSource = {
    info: (symbol, signal) =>
      new Promise((resolve, reject) => {
        const settle = (run: () => void) => (run(), settled());
        asked.push({
          symbol,
          signal,
          answer: (info) => settle(() => resolve(info as MarketInfo)),
          fail: () => settle(() => reject(new Error('503'))),
        });
      }),
    ...(watches && {
      watch(symbol, tell, lost) {
        const entry = { symbol, tell, lost, ended: false };
        told.push(entry);
        return () => (entry.ended = true);
      },
    }),
    ...more,
  };
  let changes = 0;
  const market = createMarket(
    { clock, life, report: (error) => errors.push((error as Error).message) },
    (isNew) => isNew && changes++,
  );
  const options = { source, again: 300_000, isAnyLink: false };
  const show = (symbol: string | null, hours?: TradingHours, own = options) => {
    const info: SymbolInfo | null =
      symbol === null
        ? null
        : { id: symbol, name: symbol, tickSize: 0.01, timezone: 'America/New_York', intervals: ['1h'], hours };
    market.show({ symbol: symbol ?? 'next', info, timezone: 'UTC' } as ChartState, own);
    return settled();
  };
  const see = (hidden: boolean, woke = false) => {
    life.hidden = hidden;
    for (const listener of listeners) {
      listener(woke);
    }
    return settled();
  };
  const is = () => {
    const { state } = market.now;
    return state && `${state.certain ? '' : '≈ '}${state.is}`;
  };
  return { asked, clock, errors, is, listeners, market, options, see, show, source, told, changes: () => changes };
}
const shares: MarketInfo = { hours: HOURS.shares, status: null };

test('nothing is known until the answer is there, and after a second that is worth a word', async () => {
  const { asked, clock, is, market, show } = setup();
  await show('ACME');
  expect([market.now.symbolId, market.now.answer, is(), market.isSlow]).toEqual(['ACME', 'waiting', null, false]);
  clock.advance(1000);
  expect(market.isSlow).toBe(true);
  await asked[0]!.answer({ ...shares, description: 'Acme Corporation' });
  expect([market.now.answer, market.now.answered, is(), market.isSlow]).toEqual(['here', clock.now(), 'open', false]);
  expect([market.now.info!.description, market.now.days.length]).toEqual(['Acme Corporation', 7]);
  expect(market.now.days.map(({ sessions }) => sessions.length)).toEqual([3, 3, 0, 0, 0, 3, 3]);
});

test('while it waits, a closed datafeed is news and an open one is none', async () => {
  const week: TradingHours = { week: { wed: ['09:30-16:00'] } };
  const [open, closed] = [setup(), setup({ begin: '2026-12-23T22:00Z' })];
  await Promise.all([open.show('ACME', week), closed.show('ACME', week)]);
  expect([open.is(), closed.is()]).toEqual([null, '≈ closed']);
  await open.asked[0]!.fail();
  expect([open.is(), open.market.now.answer]).toEqual(['≈ open', 'failed']);
});

test('it opens and closes by the clock, and the same object stands until then', async () => {
  const { asked, clock, is, market, options, show, changes } = setup({ begin: '2026-12-23T14:00Z' });
  await show('ACME', undefined, { ...options, again: 0 });
  await asked[0]!.answer(shares);
  const { now } = market;
  clock.advance(20 * 60_000);
  expect([is(), market.now]).toEqual(['before', now]);
  const before = changes();
  clock.advance(9 * 60_000 + 59_999);
  expect(changes()).toBe(before);
  clock.advance(1);
  expect(is()).toBe('open');
});

test('facts leave with their symbol, and late answers do not count', async () => {
  const { asked, is, market, show, told } = setup({ watches: true });
  await show('ACME');
  await show(null);
  expect([market.now.symbolId, market.now.info, asked[0]!.signal.aborted, told[0]!.ended]).toEqual([
    null,
    null,
    true,
    true,
  ]);
  await show('FAST');
  await asked[1]!.answer({ exchange: 'Fast' });
  await asked[0]!.answer({ exchange: 'Slow' });
  told[0]!.tell({ status: { state: 'halted' } });
  expect([market.now.symbolId, market.now.info!.exchange, is()]).toEqual(['FAST', 'Fast', '≈ unknown']);
});

test('another interval asks nothing, another source clears everything first', async () => {
  const { asked, market, options, show, source } = setup();
  await show('ACME');
  await asked[0]!.answer({ exchange: 'A' });
  await show('ACME');
  expect([asked.length, market.now.info!.exchange]).toEqual([1, 'A']);
  void show('ACME', undefined, { ...options, source: { ...source } });
  expect(market.now.info).toBeNull();
});

test('a halt that was told counts until a later answer names it', async () => {
  const { asked, is, market, show, told } = setup({ watches: true });
  await show('ACME');
  told[0]!.tell({ status: { state: 'halted' } });
  expect(is()).toBe('halted');
  await asked[0]!.answer({ hours: HOURS.shares });
  expect(is()).toBe('halted');
  // While a question is on its way: that answer can be older than the word.
  market.refresh();
  await settled();
  told[1]!.tell({ status: { state: 'halted', reason: 'Again' } });
  await asked[1]!.answer(shares);
  expect(market.now.state!.reason).toBe('Again');
  market.refresh();
  await settled();
  await asked[2]!.answer({ hours: HOURS.shares, status: 'broken' });
  // It still counts, but it is a word of the connection before.
  expect(is()).toBe('≈ halted');
  market.refresh();
  await settled();
  await asked[3]!.answer(shares);
  expect(is()).toBe('open');
});

test('a connection that is lost puts "open" in doubt until the status is told again', async () => {
  const { asked, is, show, told } = setup({ watches: true });
  await show('ACME');
  await asked[0]!.answer(shares);
  told[0]!.lost();
  expect(is()).toBe('≈ open');
  told[0]!.tell({ base: 'EUR' });
  expect(is()).toBe('≈ open');
  told[0]!.tell({ status: null });
  expect(is()).toBe('open');
});

test('a reload with the connection gone leaves "open" in doubt until the status is told again, by either of the two', async () => {
  const { asked, is, market, show, told } = setup({ watches: true });
  await show('ACME');
  told[0]!.tell({ status: null });
  await asked[0]!.answer({ hours: HOURS.shares });
  expect(is()).toBe('open');
  told[0]!.lost();
  const reload = async (info: MarketInfo) => {
    market.refresh();
    await settled();
    await asked.at(-1)!.answer(info);
    return is();
  };
  expect(await reload({ hours: HOURS.shares })).toBe('≈ open');
  told[1]!.tell({ status: null });
  expect(is()).toBe('open');
  expect(await reload({ hours: HOURS.shares })).toBe('≈ open');
  expect(await reload(shares)).toBe('open');
  told[3]!.tell({ status: { state: 'halted' } });
  expect(is()).toBe('halted');
  expect(await reload({ hours: HOURS.shares })).toBe('≈ halted');
});

test('a `watch` that tells the status as soon as it begins leaves nothing in doubt after a reload', async () => {
  const { asked, is, market, show } = setup({ watch: (_, tell) => (tell({ status: null }), () => {}) });
  await show('ACME');
  await asked[0]!.answer({ hours: HOURS.shares });
  market.refresh();
  await settled();
  await asked[1]!.answer({ hours: HOURS.shares });
  expect(is()).toBe('open');
});

test('it asks again by the clock, after a failure sooner, and only while the page is seen', async () => {
  const { asked, clock, errors, is, market, see, show } = setup();
  await show('ACME');
  await asked[0]!.answer(shares);
  const after = async (milliseconds: number) => {
    clock.advance(milliseconds);
    await settled();
    return asked.length;
  };
  expect([await after(299_999), await after(1)]).toEqual([1, 2]);
  await asked[1]!.fail();
  expect([market.now.answer, market.now.info!.hours, is()]).toEqual(['old', HOURS.shares, '≈ open']);
  expect([await after(29_999), await after(1)]).toEqual([2, 3]);
  await asked[2]!.fail();
  expect(errors).toEqual(['"info" of the source failed for "ACME": 503']);
  await see(true);
  expect(await after(30_000)).toBe(3);
  await see(false);
  expect(asked.length).toBe(4);
});

test('no answer in 30 s has failed, and one that comes later does not count', async () => {
  const { asked, clock, market, show } = setup();
  await show('ACME');
  clock.advance(30_000);
  expect([market.now.answer, asked[0]!.signal.aborted]).toEqual(['failed', true]);
  await asked[0]!.answer({ exchange: 'Late' });
  expect(market.now.info).toBeNull();
});

test('after a sleep nobody knows whether a halt was missed', async () => {
  const { asked, clock, is, see, show, told } = setup({ watches: true });
  await show('ACME');
  await asked[0]!.answer(shares);
  await see(true);
  clock.advance(20_000);
  await see(false);
  expect([is(), asked.length]).toEqual(['open', 1]);
  await see(true);
  clock.advance(31_000);
  await see(false);
  expect([is(), asked.length, told.length, told[0]!.ended]).toEqual(['≈ open', 2, 2, true]);
  await asked[1]!.answer(shares);
  expect(is()).toBe('open');
});

test('the clock of the source counts, and one that cannot be used does not', async () => {
  const own = setup({ time: () => Date.parse(OPEN) + 12 * HOUR });
  await own.show('ACME');
  await own.asked[0]!.answer(shares);
  expect(own.is()).toBe('closed');
  const wrong = setup({ time: () => 1e20 });
  await wrong.show('ACME');
  await wrong.asked[0]!.answer(shares);
  expect(wrong.is()).toBe('open');
  expect(wrong.errors).toEqual([
    '"time" of the source cannot be used, so the clock of the device counts: it is no time in milliseconds',
  ]);
});

test('hours of the source and of the datafeed that say something different', async () => {
  const { asked, errors, is, show } = setup();
  await show('ACME', { week: { mon: ['09:30-16:00'] } });
  await asked[0]!.answer(shares);
  expect(is()).toBe('≈ open');
  expect(errors[0]).toBe(
    'the source has "ACME" open on 2026-12-23, and the datafeed has it closed: a holiday is missing in one of them',
  );
});

test('a wrong part costs only itself, and is named', async () => {
  const { asked, errors, is, market, show } = setup();
  await show('ACME', { week: { wed: ['09:30-16:00'] } });
  await asked[0]!.answer({
    description: 5,
    exchange: 'Northgate',
    hours: { week: { monday: [] } },
    status: { state: 'open' },
    groups: [
      {
        rows: [
          { label: 'A', value: NaN },
          { value: 1 },
          { label: 'B', value: 2, link: 'javascript:alert(1)' },
          { label: 'C', value: { day: '2027-02-30' } },
        ],
      },
      5,
    ],
  });
  const { info } = market.now;
  expect([info!.exchange, info!.description, info!.hours, is()]).toEqual([
    'Northgate',
    undefined,
    undefined,
    '≈ unknown',
  ]);
  expect(info!.groups![0]!.rows!.map(({ label, value, link }) => [label, value, link])).toEqual([
    ['A', null, undefined],
    ['B', 2, undefined],
    ['C', null, undefined],
  ]);
  const prefix = '"info" of the source for "ACME": ';
  expect(errors.map((error) => error.replace(prefix, ''))).toEqual([
    '"description" is no text',
    '"hours": week has no day "monday"',
    '"status.until" has to say how long "open" counts',
    '"groups[0].rows[0].value" is no text, number, date or null',
    '"groups[0].rows[1]" has no label',
    '"groups[0].rows[2].link" must begin with https: or http:, got "javascript:alert(1)"',
    '"groups[0].rows[3].value" is no text, number, date or null',
    '"groups[1]" is no group',
  ]);
});

test('nothing that the source throws gets out, and nothing runs after the end', async () => {
  const boom = () => {
    throw new Error('boom');
  };
  const { clock, errors, listeners, market, show } = setup({ info: boom, watch: boom, time: boom });
  await show('ACME');
  expect(errors).toEqual([
    '"watch" of the source threw for "ACME": boom',
    '"time" of the source cannot be used, so the clock of the device counts: boom',
    '"info" of the source failed for "ACME": boom',
  ]);
  market.end();
  expect([clock.waiting, listeners.size]).toEqual([0, 0]);
});

test('hours that the datafeed corrects for the same symbol count at once, and the source is not asked again', async () => {
  const { asked, is, show } = setup();
  await show('ACME', { week: { wed: ['11:00-16:00'] } });
  await asked[0]!.fail();
  expect(is()).toBe('≈ closed');
  await show('ACME', { week: { wed: ['09:30-16:00'] } });
  expect([is(), asked.length]).toEqual(['≈ open', 1]);
});

test('while it waits, the break of a day is news too', async () => {
  const { is, show } = setup({ begin: '2026-12-23T17:00Z' });
  await show('ACME', { week: { wed: ['09:30-11:30', '12:30-16:00'] } });
  expect(is()).toBe('≈ break');
});

test('an "open" that the source gives until a moment ends at that moment, and not a minute later', async () => {
  const { asked, clock, is, show } = setup({ begin: '2026-12-24T03:00:00Z' });
  await show('ACME');
  await asked[0]!.answer({ ...shares, status: { state: 'open', until: Date.parse('2026-12-24T03:00:20Z') } });
  expect(is()).toBe('open');
  clock.advance(19_999);
  expect(is()).toBe('open');
  clock.advance(1);
  // An "open" of before says nothing about halts.
  expect(is()).toBe('closed');
});

test('a clock that is corrected is noticed within a minute', async () => {
  let more = 0;
  const holder = { now: () => 0 };
  const { asked, clock, is, show } = setup({ begin: '2026-12-23T12:00Z', time: () => holder.now() + more });
  holder.now = () => clock.now();
  await show('ACME');
  await asked[0]!.answer(shares);
  expect(is()).toBe('before');
  more = 3 * HOUR;
  clock.advance(59_999);
  expect(is()).toBe('before');
  clock.advance(1);
  expect(is()).toBe('open');
});

test('hours of the datafeed that cannot be read are told once for each symbol, and count for nothing', async () => {
  const { clock, errors, is, show } = setup();
  const wrong = { week: { wed: ['9-16'] } } as unknown as TradingHours;
  await show('ACME', wrong);
  clock.advance(180_000);
  await settled();
  const told = () => errors.filter((error) => error.startsWith('the trading hours of'));
  expect(told()).toEqual([
    'the trading hours of "ACME" in the datafeed: week.wed has "9-16", expected a session like "09:30-16:00"',
  ]);
  expect(is()).toBe('≈ unknown');
  await show('FAST', wrong);
  expect(told()).toHaveLength(2);
});

test('a holiday that only one of them knows is told only for a day with a main session', async () => {
  const { asked, errors, show } = setup();
  // The datafeed is open on all days but Thursday, and the source trades before the main hours on Friday only.
  await show('ACME', { week: { mon: ['00:00-24:00'], tue: ['00:00-24:00'], wed: ['00:00-24:00'] } });
  await asked[0]!.answer({
    hours: { week: { wed: ['09:30-16:00'], fri: { before: ['04:00-09:30'], main: [] } }, exceptions: {} },
  });
  expect(errors).toEqual([]);
});

test('the seven days begin with the trading day that is on: on Sunday evening that is Monday', async () => {
  const { asked, clock, market, show } = setup({ begin: '2026-12-20T22:59Z' });
  await show('ACME');
  await asked[0]!.answer({ hours: HOURS.futures, status: null });
  const days = () => market.now.days.map(({ day }) => new Date(day).toISOString().slice(5, 10));
  expect(days()).toEqual(['12-20', '12-21', '12-22', '12-23', '12-24', '12-25', '12-26']);
  clock.advance(60_000);
  expect(days()).toEqual(['12-21', '12-22', '12-23', '12-24', '12-25', '12-26', '12-27']);
});

test('other options for the same source ask anew, and a clock that cannot be used is told again for another source', async () => {
  const { asked, errors, market, options, show, source } = setup({ time: () => NaN });
  await show('ACME');
  await asked[0]!.answer({ exchange: 'A' });
  await show('ACME', undefined, { ...options, again: 1000 });
  expect([asked.length, market.now.info]).toEqual([2, null]);
  await show('ACME', undefined, { ...options, again: 1000, isAnyLink: true });
  expect([asked.length, errors.length]).toEqual([3, 1]);
  await show('ACME', undefined, { ...options, source: { ...source } });
  expect(errors).toHaveLength(2);
});
