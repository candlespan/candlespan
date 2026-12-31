import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Hit, PointerAt } from '../../../src/module-types.ts';
import { texts } from '../../../src/alerts/texts.ts';
import { chartWith, fakeBrowser, hit, MINUTE, plainServer } from '../../helpers/alerts-chart.ts';
import { alertAt, settle } from '../../helpers/some-alerts.ts';

beforeEach(fakeBrowser);
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Chart = Awaited<ReturnType<typeof chartWith>>;

/** The bell of the alert at 100, as if it was painted. 20 px are one dollar. */
function bellOf(chart: Chart) {
  const layer = chart.layer();
  const frame = {
    height: 400,
    width: 600,
    y: (price: number) => (110 - price) * 20,
    value: (y: number) => 110 - y / 20,
  };
  Object.assign(layer, {
    frame,
    painted: [
      { label: { placed: [{ alert: chart.api.now.active[0], price: 100, y: 200 }], x: 300, y: 200 }, halfWidth: 50 },
    ],
  });
  const at = { x: 300, y: 200, reach: 6, touch: false } as PointerAt;
  const bell = (layer.hit(at) as Hit[])[0]!;
  const items = (typeof bell.items === 'function' ? bell.items(at) : []) as readonly { label: string; run(): void }[];
  return {
    bell,
    at,
    items,
    run: async (label: string) => (items.find((each) => each.label === label)!.run(), settle()),
  };
}
/** What the layer asks for. */
const partsOf = (chart: Chart) => chart.layer()['parts'];
const reads = (source: { getAlerts: unknown }) => vi.spyOn(source as { getAlerts(): unknown }, 'getAlerts');

test('an answer to a write that was overtaken by a newer list does not bring back an alert that has fired', async () => {
  const { server, source } = plainServer([alertAt(100), alertAt(5)]);
  const onFire = vi.fn<() => void>();
  const chart = await chartWith({ source, onFire });
  let answer = (_: unknown) => {};
  server.answer = () => new Promise((resolve) => (answer = resolve));
  void chart.api.change(
    chart.api.now.all.find(({ id }) => id === 'at-5')!,
    { text: 'x' },
  );
  await settle();
  // The server has written it, and its answer is on the way. Then the other one fires.
  const written = [alertAt(100), alertAt(5, { text: 'x' })];
  server.alerts = [alertAt(100, hit(100)), alertAt(5, { text: 'x' })];
  server.changed();
  await settle();
  expect(onFire).toHaveBeenCalledTimes(1);
  answer({ alerts: written });
  await settle();
  await chart.pass(MINUTE);
  const isFired = !!chart.api.now.all.find(({ id }) => id === 'at-100')!.fired;
  server.changed();
  await settle();
  expect([isFired, onFire.mock.calls.length]).toEqual([true, 1]);
});

test('a new alert that has fired before the first list with it is told', async () => {
  const { server, source } = plainServer([]);
  const onFire = vi.fn<() => void>();
  const chart = await chartWith({ source, onFire });
  server.answer = async () => void (server.alerts = [alertAt(103, hit(103))]);
  await chart.api.add({ symbolId: 'AAPL', price: 103 });
  await settle();
  expect(chart.api.now.all[0]!.fired).not.toBeNull();
  expect(onFire).toHaveBeenCalledTimes(1);
});

test('a server that answers once from an older copy does not let an alert fire twice', async () => {
  const { server, source } = plainServer([alertAt(100)]);
  const onFire = vi.fn<() => void>();
  await chartWith({ source, onFire });
  for (const alerts of [[alertAt(100, hit(100))], [alertAt(100)], [alertAt(100, hit(100))]]) {
    server.alerts = alerts;
    server.changed();
    await settle();
  }
  expect(onFire).toHaveBeenCalledTimes(1);
});

test('after a sign out in onFire nobody hears of the others that have fired with it', async () => {
  const { server, source } = plainServer([alertAt(100), alertAt(101)]);
  const next = vi.fn<() => void>();
  const onFire = vi.fn<() => void>(() => chart.api.update({ source: null, onFire: next }));
  const chart: Chart = await chartWith({ source, onFire });
  server.alerts = [alertAt(100, hit(100)), alertAt(101, { ...hit(101), text: 'private' })];
  server.changed();
  await settle();
  expect([onFire.mock.calls.length, next.mock.calls.length, chart.api.now.status]).toEqual([1, 0, 'off']);
  expect(chart.said()).not.toMatch(/reached|private/);
});

test('a sign out while a bell is dragged throws nothing', async () => {
  const { source } = plainServer([alertAt(100)]);
  const chart = await chartWith({ source });
  const { bell, at } = bellOf(chart);
  const hold = bell.drag!(at);
  hold.move({ ...at, y: 220 });
  chart.api.update({ source: null });
  expect(() => [bell.title, hold.move({ ...at, y: 230 }), hold.release({ ...at, y: 230, edge: false })]).not.toThrow();
});

test('a bell of one person writes nothing for the next one', async () => {
  const [ann, bob] = [plainServer([alertAt(100)]), plainServer([alertAt(100)])];
  const chart = await chartWith({ source: ann.source });
  const { bell, at, items } = bellOf(chart);
  expect(items.length).toBeGreaterThan(1);
  chart.api.update({ source: bob.source });
  await chart.pass(0);
  for (const item of items) {
    if ('run' in item) {
      item.run();
    }
  }
  bell.press!(at);
  await settle();
  expect([ann.server.saved, bob.server.saved, chart.api.isOpen]).toEqual([[], [], false]);
});

test('without a source everything is there and empty', async () => {
  const chart = await chartWith({ source: null });
  expect(chart.api.now).toEqual({ all: [], active: [], status: 'off', pending: [], canUndo: false });
  expect([chart.notice, chart.api.isOpen, partsOf(chart).saving(), partsOf(chart).active()]).toEqual([
    null,
    false,
    [],
    [],
  ]);
  await expect(chart.api.add({ symbolId: 'AAPL', price: 103 })).rejects.toThrow(texts.otherList);
  expect(() => chart.api.create({ symbolId: 'AAPL', price: 103 })).toThrow(texts.readOnly);
  expect(() => chart.api.reload()).not.toThrow();
  chart.api.open();
  expect(chart.said()).toContain('Sign in to see your alerts');
});

test('active are those of this symbol that wait', async () => {
  const { source } = plainServer([
    alertAt(100),
    alertAt(101, { paused: true }),
    alertAt(102, hit(102)),
    alertAt(103, { symbolId: 'MSFT' }),
    alertAt(104, { symbolId: 'MSFT', paused: true }),
  ]);
  const chart = await chartWith({ source });
  expect([chart.api.now.all.length, chart.api.now.active.map(({ id }) => id), chart.api.now.status]).toEqual([
    5,
    ['at-100'],
    'ready',
  ]);
  await chart.show('MSFT');
  expect(chart.api.now.active.map(({ id }) => id)).toEqual(['at-103']);
});

test('whoever watches hears it now and with each change, and one that throws keeps the others from nothing', async () => {
  const { server, source } = plainServer([alertAt(100)]);
  const chart = await chartWith({ source });
  const heard: number[] = [];
  let isBroken = false;
  chart.api.watch(() => {
    if (isBroken) {
      throw new Error('mine');
    }
  });
  const leave = chart.api.watch(() => void heard.push(chart.api.now.all.length));
  expect(heard).toEqual([1]);
  // Nothing is another one, so nobody is told and nothing is painted.
  const { now } = chart.api;
  const { redraws } = chart;
  isBroken = true;
  await chart.pass(1000);
  partsOf(chart).active();
  await settle();
  expect([chart.api.now === now, heard.length, chart.redraws]).toEqual([true, 1, redraws]);
  server.alerts = [alertAt(100), alertAt(101)];
  server.changed();
  await settle();
  expect([heard, chart.errors, chart.redraws > redraws]).toEqual([[1, 2], ['mine'], true]);
  leave();
  server.alerts = [];
  server.changed();
  await settle();
  expect(heard).toEqual([1, 2]);
});

test('a listener that another one has taken away is not called any more', async () => {
  const { server, source } = plainServer([]);
  const chart = await chartWith({ source });
  let leave = () => {};
  let isLeaving = false;
  chart.api.watch(() => {
    if (isLeaving) {
      leave();
    }
  });
  const second = vi.fn<() => void>();
  leave = chart.api.watch(second);
  isLeaving = true;
  server.alerts = [alertAt(100)];
  server.changed();
  await settle();
  expect(second).toHaveBeenCalledTimes(1);
});

test('a line that did not move stays the same object, so the page draws nothing anew', async () => {
  const { server, source } = plainServer([alertAt(100)]);
  const chart = await chartWith({ source });
  server.answer = () => new Promise(() => {});
  const { active, pending } = chart.api.now;
  void chart.api.add({ symbolId: 'AAPL', price: 103 }).catch(() => {});
  await settle();
  expect([chart.api.now.active === active, chart.api.now.pending === pending, chart.api.now.pending.length]).toEqual([
    true,
    false,
    1,
  ]);
  expect([chart.api.now, chart.api.now.active, chart.api.now.pending].every(Object.isFrozen)).toBe(true);
});

test('what is being saved is shown at its new price, on the chart of its symbol only', async () => {
  const { server, source } = plainServer([alertAt(100), alertAt(101), alertAt(102), alertAt(50, { symbolId: 'MSFT' })]);
  const chart = await chartWith({ source });
  const parts = partsOf(chart);
  server.answer = () => new Promise(() => {});
  const at = (id: string) => chart.api.now.all.find((each) => each.id === id)!;
  const writes = [
    chart.api.change(at('at-100'), { rule: { kind: 'price', price: 99, when: 'reaches' } }),
    chart.api.change(at('at-101'), { paused: true }),
    chart.api.remove(at('at-102')),
    chart.api.change(at('at-50'), { text: 'x' }),
    chart.api.add({ symbolId: 'AAPL', price: 103 }),
  ];
  for (const each of writes) {
    each.catch(() => {});
  }
  await settle();
  expect([parts.saving(), chart.api.now.pending.length]).toEqual([[99, 103], 5]);
  await chart.show('MSFT');
  expect(parts.saving()).toEqual([50]);
});

test('the words on the lines', async () => {
  const { source } = plainServer([alertAt(100)]);
  const chart = await chartWith({ source, color: 'red' });
  const parts = partsOf(chart);
  const { all } = chart.api.now;
  expect([
    parts.words(all, 100),
    parts.words([...all, ...all], 100),
    parts.savingWords(99.5),
    parts.color(),
    bellOf(chart).bell.title,
  ]).toEqual(['Alert 100.00', 'Alerts: 2', 'Saving 99.50', 'red', 'Alert 100.00']);
});

test('why something was not done stands on the chart for 8 seconds, or until the next try', async () => {
  const { server, source } = plainServer([alertAt(100)]);
  const chart = await chartWith({ source });
  server.answer = async () => ({ refused: { text: 'Too many alerts' } });
  await bellOf(chart).run('Pause');
  expect([server.saved[0], chart.notice]).toMatchObject([
    { kind: 'change', id: 'at-100', value: { paused: true } },
    'Too many alerts',
  ]);
  await chart.pass(7999);
  expect(chart.notice).toBe('Too many alerts');
  await chart.pass(1);
  expect(chart.notice).toBeNull();
  await bellOf(chart).run('Delete');
  expect([server.saved[1]!.kind, chart.notice]).toEqual(['remove', 'Too many alerts']);
  await chart.pass(5000);
  server.answer = () => new Promise(() => {});
  await bellOf(chart).run('Pause');
  expect(chart.notice).toBeNull();
  // The time of the old sentence does not end a new one.
  const refused = await chartWith({ source: plainServer([alertAt(100)]).source });
  expect(refused.notice).toBeNull();
});

test('a second refusal has its own 8 seconds', async () => {
  const { server, source } = plainServer([alertAt(100)]);
  const chart = await chartWith({ source });
  server.answer = async () => ({ refused: { text: 'Too many alerts' } });
  await bellOf(chart).run('Pause');
  await chart.pass(5000);
  await bellOf(chart).run('Pause');
  await chart.pass(5000);
  expect(chart.notice).toBe('Too many alerts');
});

test('what was refused for one person is not said to the next one', async () => {
  const [ann, bob] = [plainServer([alertAt(100)]), plainServer([alertAt(100)])];
  const chart = await chartWith({ source: ann.source });
  ann.server.answer = async () => ({ refused: { text: 'Ann has no money' } });
  await bellOf(chart).run('Pause');
  expect(chart.notice).toBe('Ann has no money');
  chart.api.update({ source: bob.source });
  expect(chart.notice).toBeNull();
  // One that is still open ends with the account, and that is no news for anybody.
  bob.server.answer = () => new Promise(() => {});
  await chart.pass(0);
  await bellOf(chart).run('Pause');
  chart.api.update({ source: ann.source });
  await settle();
  chart.api.update({ source: null });
  await settle();
  expect(chart.notice).toBeNull();
});

test('a form opens only for an alert that can be changed here and now', async () => {
  const { server, source } = plainServer([alertAt(100), alertAt(101, hit(101)), alertAt(50, { symbolId: 'MSFT' })]);
  const chart = await chartWith({ source });
  const at = (id: string) => chart.api.now.all.find((each) => each.id === id)!;
  const seen = at('at-100');
  expect(() => chart.api.edit(at('at-50'))).toThrow(texts.otherSymbol);
  expect(() => chart.api.edit(at('at-101'))).toThrow(texts.fired);
  expect(() => chart.api.create({ symbolId: 'MSFT', price: 50 })).toThrow(texts.otherSymbol);
  expect(chart.api.isOpen).toBe(false);
  chart.api.edit(seen);
  expect([chart.api.isOpen, chart.input('Price').value]).toEqual([true, '100.00']);
  chart.api.close();
  server.alerts = [alertAt(105, { id: 'at-100' }), ...server.alerts.slice(1)];
  server.changed();
  await settle();
  expect(() => chart.api.edit(seen)).toThrow(texts.changed);
  chart.api.edit(at('at-100'));
  expect(chart.input('Price').value).toBe('105.00');
  const only = await chartWith({ source: { getAlerts: source.getAlerts } });
  expect(() => only.api.edit(only.api.now.all[0]!)).toThrow(texts.readOnly);
  expect(() => only.api.create({ symbolId: 'AAPL', price: 100 })).toThrow(texts.readOnly);
});

test('while there is no picture nothing can be added or changed', async () => {
  const { source } = plainServer([alertAt(100)]);
  const chart = await chartWith({ source }, { isDrawn: false });
  expect(chart.menuAt('plot', 100)).toEqual([]);
  expect(() => chart.api.create({ symbolId: 'AAPL', price: 100 })).toThrow(texts.otherSymbol);
  expect(() => chart.api.edit(chart.api.now.all[0]!)).toThrow(texts.otherSymbol);
  await expect(chart.api.add({ symbolId: 'AAPL', price: 100 })).rejects.toThrow(texts.otherSymbol);
  // To pause one needs no price.
  void chart.api.change(chart.api.now.all[0]!, { paused: true });
});

test('the menu of the plot and of the prices adds one at the nearest step', async () => {
  const { server, source } = plainServer([]);
  const chart = await chartWith({ source, available: ['up', 'down'] });
  for (const area of ['plot', 'price-axis']) {
    expect(chart.menuAt(area, 100.004).map(({ label }) => label)).toEqual(['Add alert at 100.00…']);
  }
  expect([chart.menuAt('time-axis', 100), chart.menuAt('plot', null)]).toEqual([[], []]);
  const [item] = chart.menuAt('plot', 100.004);
  item!.run();
  expect([chart.api.isOpen, chart.input('Price').value]).toEqual([true, '100.00']);
  await chart.press('Save');
  expect(server.saved).toMatchObject([
    {
      kind: 'create',
      value: {
        symbolId: 'AAPL',
        rule: { kind: 'price', price: 100, when: 'up' },
        text: '',
        paused: false,
        channels: [],
      },
    },
  ]);
  chart.api.close();
  // A menu can stay open while the chart goes to another symbol, or the person leaves.
  await chart.show('MSFT');
  item!.run();
  expect(chart.api.isOpen).toBe(false);
  await chart.show('AAPL');
  chart.api.update({ source: null });
  item!.run();
  expect(chart.api.isOpen).toBe(false);
});

test('a page that lets nobody choose a direction adds nothing', async () => {
  const { source } = plainServer([]);
  const chart = await chartWith({ source, available: [] });
  expect([chart.menuAt('plot', 100), chart.api.now.status]).toEqual([[], 'ready']);
});

test('a bell that is dropped at a price is saved there, and one that ends at the edge asks first', async () => {
  const { server, source } = plainServer([alertAt(100, { when: 'up', text: 'Sell' })]);
  const chart = await chartWith({ source });
  server.answer = () => new Promise(() => {});
  const drag = (edge: boolean) => {
    const { bell, at } = bellOf(chart);
    const hold = bell.drag!(at);
    const { redraws } = chart;
    hold.move({ ...at, y: 160 });
    const held = partsOf(chart).held()!;
    expect([held.price, chart.redraws]).toEqual([102, redraws + 1]);
    held.drawn = held.price;
    hold.release({ ...at, y: 160, edge });
    expect(partsOf(chart).held()).toBeNull();
  };
  drag(true);
  expect([server.saved, chart.api.isOpen, chart.input('Price').value]).toEqual([[], true, '102.00']);
  chart.api.close();
  drag(false);
  await settle();
  expect(server.saved).toMatchObject([
    { kind: 'change', id: 'at-100', value: { rule: { kind: 'price', price: 102, when: 'up' }, text: 'Sell' } },
  ]);
  expect(chart.api.isOpen).toBe(false);
  // It is being saved now.
  const { bell, at, items } = bellOf(chart);
  bell.press!(at);
  expect([items, chart.api.isOpen]).toEqual([[], false]);
});

test('a press on a bell opens its form, and where nothing can be saved the list', async () => {
  const { source } = plainServer([alertAt(100)]);
  const chart = await chartWith({ source });
  const { bell, at, items } = bellOf(chart);
  expect(items.map(({ label }) => label)).toEqual(['Edit', 'Pause', 'Delete']);
  bell.press!(at);
  expect(chart.input('Price').value).toBe('100.00');
  chart.api.close();
  const only = await chartWith({ source: { getAlerts: source.getAlerts } });
  const own = bellOf(only);
  expect([own.items, own.bell.drag]).toEqual([[], undefined]);
  own.bell.press!(own.at);
  expect([only.api.isOpen, only.said().includes('Active')]).toEqual([true, true]);
});

test('from the list an alert is paused, deleted, and brought back', async () => {
  const { server, source } = plainServer([alertAt(100)]);
  const chart = await chartWith({ source });
  chart.api.open();
  chart.api.open();
  server.answer = async (change) =>
    void (server.alerts =
      change.kind === 'remove'
        ? []
        : [alertAt(100, { paused: (change as { value: { paused: boolean } }).value.paused })]);
  await chart.press('Pause: AAPL 100.00');
  expect(chart.api.now.all[0]!.paused).toBe(true);
  await chart.press('Undo');
  expect(chart.api.now.all[0]!.paused).toBe(false);
  await chart.press('Delete: AAPL 100.00');
  expect([chart.api.now.all, chart.api.now.canUndo, chart.said().includes('No alerts yet')]).toEqual([[], true, true]);
  void chart.api.undo();
  await settle();
  expect(server.saved.map(({ kind }) => kind)).toEqual(['change', 'change', 'remove', 'create']);
  server.answer = async () => ({ refused: { text: 'Too many alerts' } });
  server.alerts = [alertAt(100)];
  server.changed();
  await settle();
  await chart.press('Pause: AAPL 100.00');
  expect(chart.said()).toContain('Too many alerts');
});

test('the button of the page opens the list, says that it is open, and can be left out', async () => {
  const { source } = plainServer([alertAt(100)]);
  const chart = await chartWith({ source });
  const button = () => chart.root.all('button').find((each) => each.textContent.trim() === 'Alerts');
  expect(button()!.getAttribute('aria-expanded')).toBe('false');
  button()!.fire('click');
  expect([chart.api.isOpen, button()!.getAttribute('aria-expanded')]).toEqual([true, 'true']);
  chart.api.close();
  expect(button()!.getAttribute('aria-expanded')).toBe('false');
  chart.api.update({ controls: false });
  expect(button()).toBeUndefined();
});

test('the plus at the crosshair is there only with its option, and only where one can be added', async () => {
  const { source } = plainServer([]);
  const chart = await chartWith({ source });
  const plus = () => chart.root.all('div').find((each) => each.getAttribute('data-part') === 'alert-plus');
  expect(plus()).toBeUndefined();
  chart.api.update({ plus: true });
  const own = plus();
  chart.api.update({});
  expect([plus() === own, own !== undefined]).toEqual([true, true]);
  const at = (value: number) =>
    chart.places.get('alert-plus')!({ width: 600, height: 400, y: () => 200 } as never, { y: 200, value } as never);
  expect(at(100.004)).not.toBeNull();
  own!.all('button')[0]!.fire('click');
  expect(own!.textContent).toContain('At 100.00');
  expect([own!.all('button')[0]!.title, own!.textContent.includes('Add alert at 100.00…')]).toEqual([
    'New alert at this price',
    true,
  ]);
  // Out of sight it is about nothing that a trader can see. The nearest step can be outside from the start.
  const drawAt = async (y: number, crosshair: unknown = null, height = 400) => {
    chart.places.get('alert-plus')!({ width: 600, height, y: () => y } as never, crosshair as never);
    await Promise.resolve();
    return own!.textContent.includes('Add alert');
  };
  expect([await drawAt(0), await drawAt(400), await drawAt(401)]).toEqual([true, true, false]);
  for (const [start, further] of [
    [200, -1],
    [-10, -11],
    [410, 411],
  ] as const) {
    await drawAt(start, { y: 200, value: 100.004 });
    own!.all('button')[0]!.fire('click');
    expect([await drawAt(start), await drawAt(200), await drawAt(further)]).toEqual([true, true, false]);
  }
  // A chart that gets lower, and a price that has no place, as one below 0 on a logarithm.
  for (const [y, height] of [
    [250, 200],
    [NaN, 400],
  ] as const) {
    await drawAt(350, { y: 350, value: 100.004 });
    own!.all('button')[0]!.fire('click');
    expect([await drawAt(y, null, 400 + y), await drawAt(y, null, height)]).toEqual([y === 250, false]);
  }
  at(100.004);
  own!.all('button')[0]!.fire('click');
  // Its menu is about a price of this symbol.
  await chart.show('MSFT');
  expect(own!.textContent).not.toContain('Add alert');
  chart.api.update({ source: null });
  expect(at(100)).toBeNull();
  chart.api.update({ plus: false });
  expect(plus()).toBeUndefined();
});

test('the plus has its name in the language that the chart has now', async () => {
  const chart = await chartWith({ source: plainServer([]).source, plus: true });
  chart.speak({ texts: { 'New alert at this price': 'Nowy alert po tej cenie' } });
  const [plus] = chart.root
    .all('div')
    .filter((each) => each.getAttribute('data-part') === 'alert-plus')
    .map((each) => each.all('button')[0]!);
  expect(plus!.title).toBe('Nowy alert po tej cenie');
});

test('a wrong option changes nothing', async () => {
  const canPaint = (css: string) => css === 'red';
  const { source } = plainServer([alertAt(100)]);
  const chart = await chartWith({ source, color: 'red' }, { canPaint });
  expect(() => chart.api.update({ source: null, color: 'redd' })).toThrow('"color" is no color');
  expect([partsOf(chart).color(), chart.api.now.all.length]).toEqual(['red', 1]);
  await expect(chartWith({ source, color: 'redd' }, { canPaint })).rejects.toThrow('"color" is no color');
});

test('on another datafeed the lines wait until the page names the source again', async () => {
  const { source } = plainServer([alertAt(100)]);
  const chart = await chartWith({ source });
  partsOf(chart).seat.drawn();
  chart.otherDatafeed();
  chart.api.update({ color: 'red' });
  expect([chart.api.now.active, chart.errors]).toEqual([
    [],
    [expect.stringContaining('The chart has another datafeed')],
  ]);
  const asked = reads(source);
  chart.api.update({ source });
  // The same source goes on.
  expect([chart.api.now.active.length, asked.mock.calls.length]).toEqual([1, 0]);
});

test('after a sleep the list is asked for, since a socket has told nothing meanwhile', async () => {
  let wall = 1e9;
  vi.spyOn(Date, 'now').mockImplementation(() => wall);
  const { source } = plainServer([alertAt(100)]);
  const chart = await chartWith({ source });
  const asked = reads(source);
  await chart.pass(1000);
  expect(asked).not.toHaveBeenCalled();
  wall += 600_000;
  await chart.pass(1000);
  expect(asked).toHaveBeenCalledTimes(1);
  chart.api.update({ source: null });
  wall += 600_000;
  await expect(chart.pass(1000)).resolves.toBeUndefined();
});

test('at the end nothing of it is left on the page, and nobody is told anything', async () => {
  const { server, source } = plainServer([alertAt(100)]);
  const chart = await chartWith({ source, plus: true }, { isDrawn: false });
  const heard = vi.fn<() => void>();
  chart.api.watch(heard);
  chart.api.open();
  heard.mockClear();
  chart.cleanup();
  server.changed();
  await settle();
  expect([heard.mock.calls.length, chart.clock.waiting, chart.api.isOpen]).toEqual([0, 0, false]);
  expect(
    chart.root.children
      .filter((each) => each.tag !== 'dialog' && each.getAttribute('role') !== 'dialog')
      .map((each) => each.tag),
  ).toEqual([]);
});
