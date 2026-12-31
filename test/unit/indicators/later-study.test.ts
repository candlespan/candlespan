import { describe, expect, test } from 'vitest';
import { sma, type ActiveIndicator, type AnyIndicator, type LaterIndicator } from '../../../src/indicators.ts';
import { singlesOf, withOptions } from '../../../src/indicators/options.ts';
import { showIndicators, type LegendLook } from '../../../src/indicators/show.ts';
import { fakeLater, type FakeCall } from '../../helpers/fake-later.ts';
import { element, fakeModule } from '../../helpers/fake-module.ts';
import { barsOf, IndicatorChart, indicators, newList } from '../../helpers/indicator-chart.ts';
import { count, settled } from '../../helpers/later-values.ts';
import { FakeClock } from '../../helpers/fake-clock.ts';

const { NaN: none } = Number;
const bars = barsOf(count(30));

/** A chart with these of `available`, and a clock of the test. */
function setup(ids: string[] = ['flow'], changes?: Partial<LaterIndicator>, look: Partial<LegendLook> = {}) {
  const { study, calls } = fakeLater(changes);
  const available = singlesOf(withOptions({}, { available: [sma, study] }).available);
  const list = newList(available);
  const items = ids.map((id) => list.add(id));
  const clock = new FakeClock();
  const all: LegendLook = {
    isShown: () => true,
    actions: () => undefined,
    canRemove: () => true,
    remove: () => {},
    reload: () => {},
    ...look,
  };
  const module = fakeModule('later', (chart) => showIndicators(chart, list, all, { clock, random: () => 0.5 }).end);
  const chart = new IndicatorChart(module);
  const layers = (shown: Partial<Parameters<IndicatorChart['frame']>[0]> = {}) =>
    chart.frame({ bars, ...shown }).flatMap(({ layers }) => layers);
  const flow = (shown?: Parameters<typeof layers>[0]) =>
    layers(shown).find(({ label }) => label?.startsWith('Order flow'))!;
  const press = () => flow().row!.actions![0]!.run(element('button'));
  /** A frame, and then the call that it has caused. */
  const begin = () => (layers(), clock.advance(0));
  const end = async (act: (call: FakeCall) => void) => {
    act(calls.at(-1)!);
    await settled();
    clock.advance(0);
  };
  return { chart, list, items, clock, calls, layers, flow, press, begin, end };
}

test('an own pane is there with its title and a dash before any answer, and is the same pane after it', async () => {
  const { chart, begin, end, flow } = setup();
  begin();
  const [, pane] = chart.fake.host.panes;
  expect(flow()).toMatchObject({ label: 'Order flow 3', texts: ['–'], lines: [], range: null, row: { always: false } });
  await end((call) => call.answer());
  expect(flow().texts).not.toEqual(['–']);
  expect(flow().range).not.toBeNull();
  expect(chart.fake.host.panes[1]).toBe(pane);
});

test('it keeps all bars until an answer has said how many it needs', async () => {
  const { chart, begin, end } = setup();
  const needs = () => chart.fake.host.panes[1]!.layers[0]!.needsBefore!(0);
  begin();
  expect(needs()).toBe(true);
  await end((call) => call.answer());
  expect(needs()).toBe(false);
});

test('a credit stands behind the title, and not in the names of the buttons', () => {
  const credit = { text: 'study by {author}', values: { author: 'Anna' } };
  const { flow } = setup(['flow'], { credit }, { actions: (_, title) => [{ icon: 'remove', label: title, run() {} }] });
  expect(flow().row).toMatchObject({ label: 'Order flow 3 · study by Anna', actions: [{ label: 'Order flow 3' }] });
});

test('a study and an SMA: the SMA has its values in the same frame', () => {
  const { layers } = setup(['flow', 'sma']);
  expect(layers()[0]).toMatchObject({ label: 'SMA 20', texts: ['$29.5'] });
});

test('a line until 1 s, then one bar shorter, and its range without that bar', async () => {
  const { begin, end, flow, clock } = setup();
  begin();
  await end((call) => call.answer());
  const [full] = [flow()];
  const next = barsOf([...count(29), 1000]);
  flow({ bars: next });
  clock.advance(999);
  const late = flow({ bars: next });
  expect(late.lines[0]!.values).toEqual(full.lines[0]!.values);
  expect(late.row!.values[0]).toMatchObject({ late: true });
  clock.advance(1);
  const short = flow({ bars: next });
  expect([short.lines[0]!.values.at(-1), short.lines[0]!.values.at(-2), short.texts]).toEqual([
    none,
    full.lines[0]!.values.at(-2),
    ['–'],
  ]);
  expect(short.range!.max).toBe(full.lines[0]!.values.at(-2));
});

describe('without values', () => {
  const problem = { type: 'problem', problem: { text: 'No trades' }, again: 'press' };

  test('the problem and the failure: a dash, no line, the button, also with menu: false and legend: false', async () => {
    const { begin, end, layers, calls, press } = setup(['flow'], undefined, { isShown: () => false });
    begin();
    // In order, so there is no row.
    expect(layers()[0]!.row).toBeNull();
    await end((call) => call.answer(problem));
    const row = (label: string, text: string) => ({
      label: 'Order flow 3',
      note: { text, kind: 'error' },
      values: [{ text: '–' }],
      actions: [{ icon: 'again', label }],
    });
    expect(layers()[0]).toMatchObject({ row: row('Start again: Order flow 3', 'No trades'), lines: [], range: null });
    press();
    expect([calls.length, calls[1]!.request.pressed]).toEqual([2, true]);
    await end((call) => call.fail(new Error('down')));
    expect(layers()[0]).toMatchObject({ row: row('Try again: Order flow 3', 'gave no usable answer') });
  });

  test('onError hears once of answers that have no value for any bar, such as one with other times', async () => {
    const { chart, begin, end, flow, clock } = setup();
    begin();
    const nothing = { type: 'values', values: { value: bars.map(() => null) }, warmup: 0 };
    await end((call) => call.answer(nothing));
    flow({ bars: barsOf(count(31)) });
    clock.advance(0);
    await end((call) => call.answer({ ...nothing, values: { value: [...nothing.values.value, null] } }));
    expect(chart.errors).toEqual(['Module "later": Indicator "flow" failed: it gave no value for any of 30 bars']);
  });

  test('onError: Indicator "flow" failed, with the reason, once for 20 prices', async () => {
    const { chart, begin, end, layers, clock } = setup();
    begin();
    await end((call) => call.fail(new Error('down')));
    for (let i = 0; i < 20; i++) {
      layers({ bars: barsOf([...count(29), i]) });
      clock.advance(10);
    }
    expect(chart.errors).toEqual([expect.stringContaining('Indicator "flow" failed: down')]);
  });
});

test('a color changes the line at once and calls nothing, a length takes everything away', async () => {
  const { begin, end, flow, list, items, calls, clock } = setup();
  begin();
  await end((call) => call.answer());
  list.change(items[0]!.key, { color: '#ff0000' });
  expect(flow().lines[0]!.color).toBe('#ff0000');
  clock.advance(0);
  expect(calls).toHaveLength(1);
  list.change(items[0]!.key, { length: 5 });
  expect(flow()).toMatchObject({ label: 'Order flow 5', texts: ['–'], range: null });
  clock.advance(0);
  expect(calls).toHaveLength(2);
});

test('the symbol or the interval of the chart changes: the signal has aborted before the first new bar', () => {
  for (const change of [{ symbol: 'MSFT' }, { interval: '1h' }] as const) {
    const { chart, begin, calls } = setup();
    begin();
    // Any other news is none here.
    chart.fake.state.set({ ...chart.fake.state.current, barWidth: 9 });
    expect(calls[0]!.signal.aborted).toBe(false);
    chart.fake.update(change);
    expect(calls[0]!.signal.aborted).toBe(true);
  }
});

test('an entry before it moves: its layer is put on anew, and no signal has aborted', () => {
  const { begin, calls, list, items, layers } = setup(['sma', 'flow'], { pane: 'main' });
  begin();
  list.remove(items[0]!.key);
  expect([layers().map(({ label }) => label), calls[0]!.signal.aborted]).toEqual([['Order flow 3'], false]);
});

test('problemOf: a problem with "change", null with the next answer and with another input', async () => {
  const said: unknown[] = [];
  const { begin, end, list, items } = setup(['flow'], undefined, {
    problemOf: ({ inputs }, problem) => void said.push([inputs.length, problem && problem.values]),
  });
  begin();
  const wrong = { type: 'problem', problem: { text: 'At most {n} days', values: { n: 7 } }, again: 'change' };
  await end((call) => call.answer(wrong));
  expect(said).toEqual([[3, { n: 7 }]]);
  list.change(items[0]!.key, { length: 5 });
  expect(said.splice(0)).toEqual([
    [3, { n: 7 }],
    [5, null],
  ]);
  begin();
  await end((call) => call.answer({ ...wrong, again: 'bars' }));
  await end((call) => call.answer());
  expect(said).toEqual([]);
});

test('remove, update({ modules: [] }): every signal has aborted, and 10 minutes later there was no more call and no timer', () => {
  const ends = [
    ({ list, items }: ReturnType<typeof setup>) => list.remove(items[0]!.key),
    ({ chart }: ReturnType<typeof setup>) => chart.fake.host.set([]),
  ];
  for (const run of ends) {
    const it = setup();
    it.begin();
    run(it);
    it.clock.advance(600_000);
    expect([it.calls.map(({ signal }) => signal.aborted), it.clock.waiting]).toEqual([[true], 0]);
  }
});

test('the same study twice with other lengths: two calls, two rows, and removing one does not touch the other', () => {
  const { begin, calls, list, items, layers } = setup(['flow', 'flow']);
  list.change(items[1]!.key, { length: 7 });
  begin();
  expect([layers().map(({ label }) => label), calls.map(({ request }) => request.inputs.length)]).toEqual([
    ['Order flow 3', 'Order flow 7'],
    [3, 7],
  ]);
  list.remove(items[0]!.key);
  expect(calls.map(({ signal }) => signal.aborted)).toEqual([true, false]);
});

test('two charts with one module: each asks for itself', async () => {
  const { study, calls } = fakeLater();
  const module = indicators({ available: [study], initial: [{ id: 'flow' }] satisfies ActiveIndicator[] });
  for (const chart of [new IndicatorChart(module), new IndicatorChart(module)]) {
    chart.frame({ bars });
  }
  await settled();
  await settled();
  expect(calls).toHaveLength(2);
});

test('neither calculate nor run, and both, throw', () => {
  const { study } = fakeLater();
  const { calculate, warmup, ...rest } = sma;
  for (const wrong of [rest, { ...study, warmup, calculate }]) {
    expect(() => indicators({ available: [wrong as unknown as AnyIndicator] })).toThrow(
      `Indicator "${wrong.id}": needs either calculate or run`,
    );
  }
});
