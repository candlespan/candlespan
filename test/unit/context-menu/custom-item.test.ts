import { expect, test, vi } from 'vitest';
import { contextMenu, customMenuItem } from '../../../src/context-menu.ts';
import type { MenuPart, MenuPlace } from '../../../src/module-types.ts';
import { FakeChart } from '../../helpers/fake-module.ts';

const item = (options: object) => () =>
  customMenuItem({ name: 'alert', label: 'Alert', onPress() {}, ...options } as never);
const PLOT: MenuPlace = { area: 'plot', price: 180, time: 1000 };

test.each([
  [{ name: '' }, 'customMenuItem: "name" must be a text'],
  [{ label: ' ' }, 'customMenuItem "alert": "label" must be a text'],
  [{ label: 5 }, 'customMenuItem "alert": "label" must be a text'],
  [{ icon: 5 }, 'customMenuItem "alert": "icon" must be the "d" of an SVG path'],
  [{ name: 5 }, 'customMenuItem: "name" must be a text'],
  [{ icon: '<svg>' }, 'customMenuItem "alert": "icon" must be the "d" of an SVG path'],
  [{ where: 'plot' }, 'customMenuItem "alert": "where" must be a function'],
  [{ onPress: undefined }, 'customMenuItem "alert": "onPress" must be a function'],
  [{ onClick() {} }, 'customMenuItem "alert": unknown option "onClick"'],
])('%o is a TypeError', (options, message) => {
  expect(item(options)).toThrow(new TypeError(message));
});

test('wrong options of contextMenu', () => {
  expect(() => contextMenu({ items: [] } as never)).toThrow(new TypeError('contextMenu: unknown option "items"'));
  expect(() => contextMenu({ change: [] } as never)).toThrow(new TypeError('contextMenu: "change" must be a function'));
});

function chartWith(options: object) {
  const chart = new FakeChart();
  chart.host.set([item(options)()]);
  const [part] = chart.parts.keys() as Iterable<MenuPart>;
  return {
    chart,
    itemAt: (place: Partial<MenuPlace> = {}) => part!.items!({ ...PLOT, ...place })?.items[0],
    api: (chart.host.apis as { alert: { update(changes: object): void } }).alert,
  };
}

test('it stands in the plot of the prices, or where the page says', () => {
  const { itemAt, api } = chartWith({});
  expect((['plot', 'pane', 'price-axis', 'time-axis'] as const).map((area) => itemAt({ area })?.key)).toEqual([
    'alert',
    undefined,
    undefined,
    undefined,
  ]);
  // While a symbol loads, or after that has failed.
  expect(itemAt({ price: null })).toBeUndefined();
  api.update({ where: ({ area }: MenuPlace) => area === 'time-axis', label: 'New' });
  expect([itemAt(), itemAt({ area: 'time-axis' })?.label]).toEqual([undefined, 'New']);
  api.update({ where: undefined });
  expect(itemAt()?.label).toBe('New');
  expect(() => api.update({ label: '' })).toThrow('"label" must be a text');
  for (const wrong of [null, 'New']) {
    expect(() => api.update(wrong as never)).toThrow('options must be an object');
  }
});

test('a press gets the chart, the place and a signal, and what it throws is reported', async () => {
  const onPress = vi.fn<(...given: unknown[]) => unknown>();
  const { chart, itemAt } = chartWith({ onPress });
  itemAt()!.run();
  const [own, place, signal] = onPress.mock.calls[0] as [{ state: { symbol: string } }, MenuPlace, AbortSignal];
  expect([own.state.symbol, place, signal.aborted]).toEqual([chart.state.current.symbol, PLOT, false]);
  onPress.mockRejectedValueOnce(new Error('later'));
  itemAt()!.run();
  await Promise.resolve();
  await vi.waitFor(() => expect(chart.errors).toHaveLength(1));
  chart.host.set([]);
  expect([signal.aborted, chart.parts.size]).toEqual([true, 0]);
});

test('what a press throws after the item has gone is no failure', async () => {
  let fail!: (error: Error) => void;
  const { chart, itemAt } = chartWith({ onPress: () => new Promise((_, reject) => (fail = reject)) });
  itemAt()!.run();
  chart.host.set([]);
  fail(new Error('aborted'));
  await new Promise((done) => setTimeout(done));
  expect(chart.errors).toEqual([]);
});
