import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { readAlert } from '../../../src/alerts/read.ts';
import { alertsIn } from '../../../src/storage/alerts.ts';
import type { Bar, ChartState } from '../../../src/types.ts';
import { bar, chartWith, DAY, fakeBrowser, MINUTE, NOW } from '../../helpers/alerts-chart.ts';
import { row, watcher } from '../../helpers/alert-watcher.ts';
import { settle } from '../../helpers/some-alerts.ts';
import { memoryTable } from '../../helpers/storage/memory-table.ts';

const { signal } = new AbortController();
const NEW = {
  symbolId: 'AAPL',
  rule: { kind: 'price', price: 100, when: 'reaches' },
  text: '',
  paused: false,
  channels: [],
} as const;
/** Days around the bar of an alert from five days ago. */
const daysAt = (price: number) =>
  [6, 5, 4].map((day) => ({ time: NOW - day * DAY, open: price, high: price + 1, low: price - 1, close: price }));

/** Ann has an alert at 100 from five days ago, when the price was 99. The chart has only the last minutes. */
async function withOldAlert() {
  const source = alertsIn('ann', 'demo', memoryTable());
  await source.save(
    {
      kind: 'create',
      requestId: 'r',
      id: 'a',
      value: { ...NEW, bar: { time: NOW - 5 * DAY, interval: '1m', open: 99 } },
    },
    signal,
  );
  return source;
}
const active = ({ api }: Awaited<ReturnType<typeof chartWith>>) => api.now.active.map(({ id }) => id);

beforeEach(fakeBrowser);
afterEach(() => vi.unstubAllGlobals());

test('one failed question for old bars does not switch an alert off for the whole visit', async () => {
  const source = await withOldAlert();
  const chart = await chartWith({ source: null });
  chart.feed.past = async () => {
    throw new Error('503');
  };
  chart.api.update({ source });
  await chart.pass(0);
  await chart.pass(0);
  expect(chart.feed.pastAsked).toBe(1);
  chart.feed.past = async () => daysAt(99);
  expect([active(chart), chart.notice]).toEqual([[], null]);
  await chart.pass(15_000);
  expect(active(chart)).toEqual(['a']);
});

test('a look at another symbol while old bars are asked for does not switch an alert off', async () => {
  const source = await withOldAlert();
  const chart = await chartWith({ source: null });
  let answer = (_: readonly Bar[]) => {};
  chart.feed.past = () => new Promise((resolve) => (answer = resolve));
  chart.api.update({ source });
  await chart.pass(0);
  await chart.pass(0);
  await chart.show('MSFT');
  const old = daysAt(99);
  answer(old);
  await settle();
  chart.feed.past = async () => old;
  await chart.show('AAPL');
  await chart.pass(MINUTE);
  chart.api.update({});
  expect(active(chart)).toEqual(['a']);
});

test('with an answer about the old bars the alert stands, and fires once', async () => {
  const source = await withOldAlert();
  const onFire = vi.fn<() => void>();
  const chart = await chartWith({ source: null, onFire });
  chart.feed.past = async () => daysAt(99);
  chart.api.update({ source });
  await chart.pass(0);
  await chart.pass(0);
  expect(active(chart)).toEqual(['a']);
  await chart.pass(0);
  await chart.send(bar(0, 99), bar(0, 101), bar(0, 99));
  expect([onFire.mock.calls.length, chart.api.now.all[0]!.fired!.price]).toEqual([1, 101]);
});

test('a price that was seen is not lost when the record cannot be written once', async () => {
  const { chart, onFire, setBroken } = await watching();
  setBroken(true);
  await chart.send(bar(0, 101));
  setBroken(false);
  expect(chart.errors).toEqual(['An alert has fired and could not be stored: busy']);
  await chart.send(bar(0, 102), bar(1, 99), bar(1, 103));
  await chart.pass(1000);
  await chart.send(bar(2, 104));
  // With the first price that was there, and not one of those that came while it was tried again.
  expect([onFire.mock.calls.length, chart.api.now.all[0]!.fired!.price, chart.notice, chart.notices]).toEqual([
    1,
    101,
    null,
    [],
  ]);
});

test('two charts of one browser with the same alert tell of it once', async () => {
  const table = memoryTable();
  const onFire = vi.fn<() => void>();
  const [one, two] = [
    await chartWith({ source: alertsIn('ann', 'demo', table), onFire }),
    await chartWith({ source: alertsIn('ann', 'demo', table), onFire }),
  ];
  await one.api.add({ symbolId: 'AAPL', price: 100 });
  two.api.reload();
  for (const each of [one, two]) {
    await each.pass(0);
    await each.pass(0);
  }
  expect([one.subscriptions, two.subscriptions]).toEqual([1, 1]);
  await Promise.all([one.send(bar(0, 101)), two.send(bar(0, 101))]);
  await settle();
  expect(onFire).toHaveBeenCalledTimes(1);
});

test('after the data were cleared a new alert counts at once, in the tab that adds it and in the other one', async () => {
  const table = memoryTable();
  let time = NOW;
  const onFire = vi.fn<() => void>();
  const [one, two] = [
    await chartWith({ source: alertsIn('ann', 'demo', table, () => time), onFire }),
    await chartWith({ source: alertsIn('ann', 'demo', table, () => time), onFire }),
  ];
  for (const price of [150, 151, 152]) {
    await one.api.add({ symbolId: 'AAPL', price });
  }
  two.api.reload();
  await two.pass(0);
  expect(two.api.now.all).toHaveLength(3);
  time += MINUTE;
  await table.change(async (rows) => rows.remove(['alerts', 'demo']));
  void one.api.add({ symbolId: 'AAPL', price: 100 });
  await settle();
  two.api.reload();
  for (const each of [one, two]) {
    await each.pass(0);
    await each.pass(0);
    expect(each.api.now).toMatchObject({ all: [{ rule: { price: 100 } }], pending: [] });
    expect(each.errors).toEqual([]);
  }
  await one.send(bar(0, 101));
  expect(onFire).toHaveBeenCalledTimes(1);
});

test('a price that was reached while another symbol was shown fires nothing', async () => {
  const onFire = vi.fn<() => void>();
  const chart = await chartWith({ source: alertsIn('ann', 'demo', memoryTable()), onFire });
  await chart.api.add({ symbolId: 'AAPL', price: 100 });
  await chart.pass(0);
  await chart.send(bar(0, 99));
  await chart.show('MSFT');
  await chart.show('AAPL', 101);
  await chart.pass(0);
  await chart.send(bar(0, 101), bar(1, 102));
  expect([chart.subscriptions, onFire.mock.calls.length]).toEqual([2, 0]);
});

test('old bars that a datafeed does not have are said to the trader, and not called a change', async () => {
  for (const [days, reason] of [
    [[], 'Cannot be compared with the prices of then'],
    [daysAt(49), 'Prices have changed since'],
  ] as const) {
    const source = await withOldAlert();
    const chart = await chartWith({ source: null });
    chart.feed.past = async () => days;
    chart.api.update({ source });
    await chart.pass(0);
    await chart.pass(0);
    chart.api.open();
    expect([active(chart), chart.notice]).toEqual([[], 'An alert is not watched now. The list says why']);
    expect(chart.said()).toContain(reason);
    chart.cleanup();
  }
});

test('a split that the loaded bars show is said with the picture that has them', async () => {
  const source = alertsIn('ann', 'demo', memoryTable());
  await source.save(
    {
      kind: 'create',
      requestId: 'r',
      id: 'a',
      value: { ...NEW, bar: { time: bar(-1, 0).time, interval: '1m', open: 198 } },
    },
    signal,
  );
  const chart = await chartWith({ source }, { isDrawn: false });
  await chart.pass(0);
  expect(chart.notice).toBeNull();
  chart.draw();
  chart.layer()['parts'].active();
  await settle();
  expect(chart.notice).toBe('An alert is not watched now. The list says why');
});

test('an old alert is compared again after a split that came while another symbol was on the chart', async () => {
  const source = await withOldAlert();
  const chart = await chartWith({ source: null });
  chart.feed.past = async () => daysAt(99);
  chart.api.update({ source });
  await chart.pass(0);
  await chart.pass(0);
  expect(active(chart)).toEqual(['a']);
  await chart.show('MSFT'); // without an alert
  chart.feed.past = async () => daysAt(49.5);
  await chart.show('AAPL', 49.5);
  await chart.pass(0);
  await chart.pass(0);
  expect([active(chart), chart.notice]).toEqual([[], 'An alert is not watched now. The list says why']);
});

test('a question for old bars that nobody answers is asked again', async () => {
  const source = await withOldAlert();
  const chart = await chartWith({ source: null });
  chart.feed.past = () => new Promise(() => {});
  chart.api.update({ source });
  await chart.pass(0);
  await chart.pass(0);
  chart.feed.past = async () => daysAt(99);
  await chart.pass(30_000);
  await chart.pass(15_000);
  expect(active(chart)).toEqual(['a']);
});

/** A chart with an alert at 100 that has seen 99. */
async function watching() {
  const table = memoryTable();
  const { change } = table;
  const onFire = vi.fn<() => void>();
  const chart = await chartWith({ source: alertsIn('ann', 'demo', table), onFire });
  await chart.pass(0);
  await chart.api.add({ symbolId: 'AAPL', price: 100 });
  await chart.pass(0);
  await chart.send(bar(0, 99));
  /** The browser refuses every transaction. */
  const setBroken = (isBroken: boolean) =>
    void (table.change = isBroken ? () => Promise.reject(new DOMException('busy', 'UnknownError')) : change);
  return { chart, onFire, setBroken, table };
}

test('while the record cannot be stored the chart says that the price was reached, and tells of it once when it is', async () => {
  const { chart, onFire, setBroken } = await watching();
  setBroken(true);
  await chart.send(bar(0, 101));
  for (const milliseconds of [1000, 2000]) {
    await chart.pass(milliseconds);
  }
  expect(chart.notice).toBe('AAPL reached 100.00, but this cannot be saved. Trying again');
  await chart.show('MSFT');
  await chart.pass(4000);
  setBroken(false);
  await chart.pass(8000);
  await chart.pass(15_000);
  expect([onFire.mock.calls.length, chart.notice, chart.api.now.all[0]!.fired]).toEqual([
    1,
    null,
    { time: NOW, price: 101 },
  ]);
  expect(chart.errors.filter((each) => each.includes('could not be stored'))).toHaveLength(1);
});

test('a price that comes while the list cannot be read counts too', async () => {
  const { chart, onFire, setBroken } = await watching();
  setBroken(true);
  chart.api.reload();
  await settle();
  expect(chart.api.now.status).toBe('failed');
  await chart.send(bar(0, 101));
  setBroken(false);
  await chart.pass(1000);
  expect(onFire).toHaveBeenCalledTimes(1);
});

test('an alert whose message another tab has just changed fires all the same', async () => {
  const { chart, onFire, table } = await watching();
  const [alert] = chart.api.now.all;
  const { rule, paused, channels, rev } = alert!;
  await alertsIn('ann', 'demo', table).save(
    { kind: 'change', requestId: 'r', id: alert!.id, basedOn: rev, value: { rule, paused, channels, text: 'Sell' } },
    signal,
  );
  await chart.send(bar(0, 101));
  expect([onFire.mock.calls.length, chart.api.now.all[0]!.text]).toEqual([1, 'Sell']);
});

test('a datafeed that gives no second stream is said to the trader until it does', async () => {
  const chart = await chartWith({ source: alertsIn('ann', 'demo', memoryTable()) });
  await chart.pass(0);
  chart.feed.isDown = true;
  await chart.api.add({ symbolId: 'AAPL', price: 100 });
  await chart.pass(0);
  chart.api.open();
  expect([chart.notice, chart.said().includes('Not watched: no prices come')]).toEqual([
    'An alert is not watched now. The list says why',
    true,
  ]);
  chart.feed.isDown = false;
  await chart.pass(15_000);
  expect([chart.notice, chart.subscriptions]).toEqual([null, 1]);
});

test('a page that was opened in the background and has drawn nothing yet watches too', async () => {
  const onFire = vi.fn<() => void>();
  const chart = await chartWith({ source: await withOldAlert(), onFire }, { isDrawn: false });
  chart.feed.past = async () => daysAt(99);
  await chart.pass(999);
  expect(chart.feed.pastAsked).toBe(0);
  await chart.pass(1);
  await chart.pass(0);
  await chart.send(bar(0, 99));
  // Its first picture begins nothing anew.
  chart.draw();
  chart.api.update({});
  await chart.send(bar(0, 101));
  expect([chart.subscriptions, onFire.mock.calls.length]).toEqual([1, 1]);
});

test('a price that was reached while nobody watched fires nothing, and the trader hears of it until it is confirmed', async () => {
  const { chart, onFire } = await watching();
  chart.draw(bar(-1, 99), bar(0, 99), bar(1, 101), bar(2, 102));
  chart.api.update({});
  chart.api.open();
  expect([chart.notice, onFire.mock.calls.length, active(chart).length]).toEqual([
    'A price was reached while nobody watched. The list says which',
    0,
    1,
  ]);
  expect(chart.said()).toContain('The price was there while nobody watched');
  await chart.api.change(chart.api.now.all[0]!, { rule: { kind: 'price', price: 100, when: 'reaches' } });
  expect(chart.notice).toBeNull();
});

test('after a split an alert is watched again when its price is confirmed, also while the last bar is the one of then', async () => {
  const source = alertsIn('ann', 'demo', memoryTable());
  const before = await chartWith({ source });
  await before.api.add({ symbolId: 'AAPL', price: 100 });
  before.cleanup();
  const chart = await chartWith({ source: null });
  chart.draw(bar(-1, 49.5), bar(0, 49.5));
  chart.api.update({ source });
  await chart.pass(0);
  expect([active(chart).length, chart.notice]).toEqual([0, expect.stringContaining('not watched')]);
  chart.api.edit(chart.api.now.all[0]!);
  await chart.press('Save');
  await settle();
  expect([chart.api.now.all[0]!.bar!.open, active(chart).length, chart.notice]).toEqual([49.5, 1, null]);
});

test('at the end no timer is left', async () => {
  const { chart, setBroken } = await watching();
  setBroken(true);
  await chart.send(bar(0, 101));
  chart.cleanup();
  await settle();
  expect(chart.clock.waiting).toBe(0);
});

test('the list says of each alert why it waits', async () => {
  const each = watcher(
    row(103),
    row(104, { bar: { time: bar(-1, 0).time, interval: '1m', open: 198 } }),
    row(105, { bar: { time: NOW - 5 * DAY, interval: '1m', open: 99 } }),
    ...[
      row(106, { symbolId: 'MSFT' }),
      row(107, { symbolId: 'MSFT', paused: true }),
      row(108, { symbolId: 'MSFT', fired: { time: NOW, price: 108 } }),
    ],
  );
  each.now.feed.past = () => new Promise(() => {});
  each.page.hidden = true;
  expect(await each.show()).toEqual(['at-103']);
  const rest = ['elsewhere', null, null];
  expect([each.reasons(), each.here.worstOf(each.list.alerts)]).toEqual([
    ['waiting', 'check', 'waiting', ...rest],
    'stopped',
  ]);
  await each.send(bar(0, 99));
  expect(each.reasons()).toEqual([null, 'check', 'waiting', ...rest]);
  expect([each.here.worstOf([each.list.alerts[0]!]), each.here.worstOf([])]).toEqual([null, null]);
});

test('before there is a picture nothing is watched, and that is no more than waiting', () => {
  const { here, list } = watcher(row(103));
  expect(here.stand(list.alerts, { symbol: 'aapl', info: { id: 'AAPL' } } as ChartState, null)).toEqual([]);
  expect([here.reasonOf(list.alerts[0]!), here.bar]).toEqual(['waiting', undefined]);
  expect(here.stand(list.alerts, { symbol: 'aapl' } as ChartState, null)).toEqual([]);
  expect(here.reasonOf(list.alerts[0]!)).toBe('elsewhere');
});

test('the first live price is compared with the last one on the chart', async () => {
  const { show, send, told } = watcher(row(100, { bar: { time: bar(-3, 0).time, interval: '1m', open: 99 } }));
  await show({ bars: [bar(-3, 99), bar(-2, 99), bar(-1, 99), bar(0, 102)] });
  await send(bar(0, 99));
  expect(told.map(({ fired }) => fired!.price)).toEqual([99]);
});

test('a page that is seen by nobody, or that has old bars, waits for a price of now', async () => {
  const { show, send, told, page, reasons } = watcher(row(100));
  page.hidden = true;
  await show();
  expect(reasons()).toEqual(['waiting']);
  await send(bar(0, 101));
  expect([told, reasons()]).toEqual([[], [null]]);
});

test('the stream goes on with each picture, and another datafeed, symbol, interval or nothing to watch ends it', async () => {
  const all = [row(103), row(103, { id: 'msft', symbolId: 'MSFT' })];
  const each = watcher(...all);
  const streams = () => [first.handlers.length, first.ended];
  const first = each.now.feed;
  await each.show();
  await each.show({ bars: [...each.now.bars, bar(1, 99)] });
  expect(streams()).toEqual([1, 0]);
  await each.show({ symbol: 'AAPL' });
  expect(streams()).toEqual([2, 1]);
  await each.show({ interval: '1D', bars: [bar(-1440, 99), bar(0, 99)] });
  expect(streams()).toEqual([3, 2]);
  await each.show({ interval: '1m', bars: [bar(-1, 99), bar(0, 99)], symbol: 'msft', id: 'MSFT' });
  expect(streams()).toEqual([4, 3]);
  const next = each.makeFeed();
  await each.show({ feed: next });
  expect([streams(), next.handlers.length]).toEqual([[4, 4], 1]);
  each.list.alerts = [];
  await each.show();
  expect([next.handlers.length, next.ended]).toEqual([1, 1]);
});

test('what goes wrong with the datafeed is told to the page', async () => {
  const each = watcher(row(103), row(105, { bar: { time: NOW - 5 * DAY, interval: '1m', open: 99 } }));
  each.now.feed.isDown = true;
  each.now.feed.past = async () => {
    throw new Error('503');
  };
  await each.show();
  expect(each.errors.sort()).toEqual([
    'The alerts get no prices: one stream only',
    'The prices of before cannot be compared, and are asked for again: 503',
  ]);
  expect(each.reasons()).toEqual(['failing', 'waiting']);
});

test('of prices that come while the first one is stored none is a second time', async () => {
  const { show, send, store, told } = watcher(row(100));
  let done = () => {};
  store.mockImplementation(
    async (item, fired) => (await new Promise<void>((resolve) => (done = resolve)), { alerts: [{ ...item, fired }] }),
  );
  await show();
  await send(bar(0, 101), bar(0, 99), bar(0, 101));
  expect(store).toHaveBeenCalledTimes(1);
  done();
  await settle();
  expect(told.map(({ fired }) => fired!.price)).toEqual([101]);
  // The bars between the two are asked for first, and meanwhile the next price is there.
  const gap = watcher(row(100));
  gap.store.mockImplementation(() => new Promise(() => {}));
  await gap.show();
  await gap.send(bar(9, 101), bar(9, 99));
  expect(gap.store).toHaveBeenCalledTimes(1);
});

test('what has fired is told with the record that is stored, and the list has it at once', async () => {
  const { show, send, told, list, changed, store } = watcher(row(105), row(100));
  await show();
  store.mockImplementation(async () => ({ alerts: [row(105), row(100, { fired: { time: 5, price: 100.5 } })] }));
  changed.mockClear();
  await send(bar(0, 101));
  expect(told).toMatchObject([{ id: 'at-100', fired: { time: 5, price: 100.5 } }]);
  expect([list.alerts[1]!.fired, list.read.mock.calls.length, changed.mock.calls.length]).toEqual([
    { time: 5, price: 100.5 },
    0,
    1,
  ]);
});

test('it is told also when a newer list does not have it any more', async () => {
  for (const alerts of [[], [row(100)]]) {
    const { show, send, told, store } = watcher(row(100));
    await show();
    store.mockImplementation(async () => ({ alerts }));
    await send(bar(0, 101));
    expect(told).toMatchObject([{ id: 'at-100', fired: { time: NOW, price: 101 } }]);
  }
});

test('it is not told after a sign out by who has heard of the new list', async () => {
  const { show, send, told, here, list, changed } = watcher(row(100));
  await show();
  changed.mockImplementation(() => list.alerts[0]!.fired && here.end());
  await send(bar(0, 101));
  expect([list.alerts[0]!.fired?.price, told]).toEqual([101, []]);
});

test('one that another tab has changed is read again, tells nothing, and fires at its new price', async () => {
  const { show, send, told, store, list, changed } = watcher(row(100));
  await show();
  store.mockImplementationOnce(async () => null);
  changed.mockClear();
  await send(bar(0, 101));
  expect([told, list.read.mock.calls.length, changed.mock.calls.length]).toEqual([[], 1, 1]);
  list.alerts = [readAlert(row(105, { id: 'at-100' }))];
  await show();
  await send(bar(0, 106));
  expect(told).toMatchObject([{ id: 'at-100', rule: { price: 105 }, fired: { price: 106 } }]);
});

test('one that was moved while its record could not be stored waits for its new price at once', async () => {
  for (const failures of [1, 3]) {
    const { show, send, store, list, clock, reasons, told } = watcher(row(100));
    await show();
    store.mockRejectedValue(new Error('full'));
    await send(bar(0, 101));
    for (let i = 1; i < failures; i++) {
      clock.advance(1000 * 2 ** (i - 1));
      await settle();
    }
    expect(reasons()).toEqual([failures < 3 ? null : 'unsaved']);
    store.mockReset();
    store.mockImplementation(async (item, fired) => {
      const [now] = list.alerts;
      return item.rule.price === now!.rule.price ? { alerts: [{ ...now!, fired }] } : null;
    });
    list.alerts = [readAlert(row(102, { id: 'at-100', rev: 2 }))];
    await show({ bars: [bar(-2, 99), bar(-1, 99), bar(0, 101)] });
    expect(reasons()).toEqual([null]);
    await send(bar(0, 103));
    expect(told).toMatchObject([{ rule: { price: 102 }, fired: { price: 103 } }]);
    clock.advance(60_000);
    await settle();
    expect([told.length, clock.waiting]).toEqual([1, 1]);
  }
});

test('a record that cannot be stored is tried again after 1, 2, 4 and 8 seconds, and then every 15', async () => {
  const { show, send, store, clock, here, reasons, errors, changed } = watcher(row(100));
  await show();
  store.mockRejectedValue(new Error('busy'));
  await send(bar(0, 101));
  changed.mockClear();
  const tries: number[] = [];
  const stored: boolean[] = [];
  for (let second = 1; second <= 46; second++) {
    const before = store.mock.calls.length;
    clock.advance(1000);
    await settle();
    if (store.mock.calls.length === before) {
      continue;
    }
    tries.push(second);
    stored.push(!here.notStored);
  }
  expect(tries).toEqual([1, 3, 7, 15, 30, 45]);
  // Two failures are no matter for a trader.
  expect(stored).toEqual([true, false, false, false, false, false]);
  expect([reasons(), errors, changed.mock.calls.length]).toEqual([
    ['unsaved'],
    ['An alert has fired and could not be stored: busy'],
    5,
  ]);
});

test('a price that was seen and is still being stored was not missed', async () => {
  const { show, send, store, reasons, list } = watcher(row(100));
  await show();
  store.mockRejectedValue(new Error('busy'));
  await send(bar(0, 101));
  await show({ bars: [bar(-1, 99), bar(0, 101), bar(1, 101)] });
  expect(reasons()).toEqual([null]);
  expect(list.alerts).toHaveLength(1);
});

test('whether a price was missed is looked up in the bars that are there now', async () => {
  const { show, reasons } = watcher(row(100));
  await show({ bars: [bar(-2, 99), bar(-1, 99), bar(0, 99), bar(1, 99)] });
  expect(reasons()).toEqual([null]);
  await show({ bars: [bar(-1, 99), bar(0, 99), bar(1, 101), bar(2, 101)] });
  expect(reasons()).toEqual(['missed']);
  await show({ bars: [bar(-2, 99), bar(-1, 99), bar(0, 99), bar(1, 99)] });
  expect(reasons()).toEqual([null]);
});

test('a price that a closed bar gets late was missed, before there is another bar', async () => {
  const { show, reasons } = watcher(row(100));
  const bars = [bar(-2, 99), bar(-1, 99), bar(0, 99), bar(1, 99)];
  await show({ bars });
  expect(reasons()).toEqual([null]);
  const corrected = [bars[0]!, bars[1]!, { ...bars[2]!, high: 101 }, bars[3]!];
  await show({ bars: corrected });
  expect(reasons()).toEqual(['missed']);
  // Now it is the last one, which is still being watched.
  await show({ bars: corrected.slice(0, 3) });
  expect(reasons()).toEqual([null]);
  await show({ bars });
  expect(reasons()).toEqual([null]);
});

test('with each new bar only that one is looked at, unless one of before has changed', async () => {
  let reads = 0;
  const counted = (minute: number, price: number): Bar => ({
    ...bar(minute, price),
    get high() {
      return (reads++, price);
    },
  });
  const { show, reasons } = watcher(row(100, { bar: { time: bar(-50, 0).time, interval: '1m', open: 99 } }));
  const bars = Array.from({ length: 51 }, (_, i) => counted(i - 50, 99));
  const look = async (...next: Bar[]) => {
    await show({ bars: next });
    reads = 0;
    return [...reasons(), reads];
  };
  expect((await look(...bars))[1]).toBeGreaterThan(40);
  bars[50] = counted(0, 98);
  expect(await look(...bars, counted(1, 98))).toEqual([null, 1]);
  // A new price in the last one.
  expect(await look(...bars, counted(1, 97))).toEqual([null, 0]);
  // Its price came late.
  bars[20] = counted(-30, 101);
  expect((await look(...bars, counted(1, 98), counted(2, 98)))[0]).toBe('missed');
  bars[20] = counted(-30, 99);
  expect((await look(...bars, counted(1, 98), counted(2, 98), counted(3, 98)))[0]).toBe(null);
  expect((await look(...bars, counted(1, 101), counted(2, 98), counted(3, 98), counted(4, 98)))[0]).toBe('missed');
});

test('after the end nothing is stored again, told or shown', async () => {
  for (const isStored of [true, false]) {
    const { show, send, here, store, told, errors, clock, changed, now } = watcher(
      row(100),
      row(105, { bar: { time: NOW - 5 * DAY, interval: '1m', open: 99 } }),
    );
    let old = (_: readonly Bar[]) => {};
    now.feed.past = () => new Promise((resolve) => (old = resolve));
    let end = () => {};
    store.mockImplementation(
      (item, fired) =>
        new Promise(
          (resolve, reject) =>
            (end = () => (isStored ? resolve({ alerts: [{ ...item, fired }] }) : reject(new Error('busy')))),
        ),
    );
    await show();
    await send(bar(0, 101));
    changed.mockClear();
    here.end();
    end();
    old(daysAt(99));
    await settle();
    clock.advance(30_000);
    await settle();
    expect([told, errors, store.mock.calls.length, changed.mock.calls.length, now.feed.ended]).toEqual([
      [],
      [],
      1,
      0,
      1,
    ]);
    // A picture that comes late begins nothing.
    await show();
    expect(now.feed.handlers).toHaveLength(1);
  }
});

test('a look at all alerts of the symbol takes a step for each, not one for each pair', async () => {
  const { here, show, list } = watcher(...Array.from({ length: 200 }, (_, i) => row(103 + i, { id: `a${i}` })));
  let reads = 0;
  list.alerts = list.alerts.map(({ id, ...each }) => ({
    ...each,
    get id() {
      reads++;
      return id;
    },
  }));
  await show();
  reads = 0;
  expect(here.worstOf(list.alerts)).toBeNull();
  expect(reads).toBeLessThan(200 * 10);
});

/** A datafeed that counts in ticks says 57 * 0.01, which is 0.5700000000000001. */
const COUNTED = 57 * 0.01;
const lowRow = (open: number) => row(0.57, { bar: { time: bar(-1, 0).time, interval: '1m', open } });

test('a price that is only a float error above the alert has arrived at it', async () => {
  const { send, show, told } = watcher(lowRow(0.59));
  await show({ bars: [bar(-2, 0.59), bar(-1, 0.59), bar(0, 0.59)] });
  await send(bar(0, 0.58));
  expect(told).toEqual([]);
  await send(bar(0, COUNTED));
  expect(told.length).toBe(1);
});

test('a price that stood on the alert but for a float error does not cross it when it leaves', async () => {
  const { send, show, told } = watcher(lowRow(COUNTED));
  await show({ bars: [bar(-2, COUNTED), bar(-1, COUNTED), bar(0, COUNTED)] });
  await send(bar(0, 0.56));
  expect(told).toEqual([]);
  await send(bar(0, COUNTED));
  expect(told.length).toBe(1);
});
