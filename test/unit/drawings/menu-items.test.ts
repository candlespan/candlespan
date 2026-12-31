import { expect, test, vi } from 'vitest';
import { horizontalLine, trendLine } from '../../../src/drawings.ts';
import { layersOf } from '../../../src/chart/panes.ts';
import type { ChartDrawings } from '../../../src/drawings/chart/chart-drawings.ts';
import { menuItems } from '../../../src/drawings/menu-items.ts';
import type { Frame, Hit, PointerAt } from '../../../src/module-types.ts';
import { DrawingChart } from '../../helpers/drawings/drawn.ts';
import { LINE } from '../../helpers/drawings/frames.ts';
import { groupsOf, placeIn, press, written } from '../../helpers/menu-parts.ts';
import { readColor } from '../../helpers/read-color.ts';

vi.mock('../../../src/render/css-color.ts', () => ({ cssColors: () => readColor }));

const AT = { x: 495, y: 164, reach: 6 } as PointerAt;

function withLines() {
  const chart = new DrawingChart({ available: [trendLine, horizontalLine] });
  const [key, other] = [
    chart.api.add({ tool: 'trend-line', points: LINE }).key,
    chart.api.add({ tool: 'horizontal-line', points: LINE.slice(0, 1) }).key,
  ];
  chart.api.select(null);
  chart.paint();
  const hit = () =>
    layersOf(chart.host.panes[0]!).flatMap((layer) => (layer.hit?.(AT, {} as Frame) ?? []) as Hit[])[0]!;
  const items = () => (hit().items as (at: PointerAt) => ReturnType<typeof groupsOf>[number]['items'])(AT);
  const keys = () => chart.api.now.drawings.map(({ drawing }) => drawing.key);
  const drawing = () => chart.api.now.drawings.find((each) => each.drawing.key === key)!.drawing;
  return { chart, key, other, hit, items, keys, drawing };
}

test('a line under the pointer has what the bar of the selected one has, and settings only with our buttons', () => {
  const { hit, items } = withLines();
  expect(hit().title).toMatch(/^Trend line, /);
  expect(written(items())).toEqual(['Copy', 'Lock', 'Hide', 'Bring to front', 'Send to back', 'Delete']);
});

test('each item does it to this one, also after it was selected or not', () => {
  const { chart, key, other, items, keys, drawing } = withLines();
  press(items(), 'lock');
  expect(drawing().locked).toBe(true);
  chart.paint();
  expect(written(items())).toContain('Unlock');
  press(items(), 'lock');
  expect(drawing()).not.toHaveProperty('locked');
  // The front one first.
  expect(keys()).toEqual([other, key]);
  press(items(), 'front');
  expect(keys()).toEqual([key, other]);
  chart.api.select(key);
  press(items(), 'hide');
  expect([drawing().hidden, chart.api.now.selected]).toEqual([true, null]);
});

test('what was kept from an open menu does nothing once the drawing has gone, and its title is not there', () => {
  const { chart, key, hit, items, keys } = withLines();
  const [old, kept] = [hit(), items()];
  chart.api.remove(key);
  const left = keys();
  for (const { key } of kept) {
    press(kept, key);
  }
  expect([old.title, keys()]).toEqual([undefined, left]);
});

test('the menu key opens the one that is selected, and the free plot can hide them all', () => {
  const { chart, key } = withLines();
  expect(groupsOf(chart)).toEqual([]);
  chart.api.select(key);
  expect(groupsOf(chart)).toMatchObject([{ title: expect.stringMatching(/^Trend line, /) }]);
  const all = () => groupsOf(chart, placeIn('plot'))[0]!.items;
  expect(written(all())).toEqual(['Hide all drawings']);
  press(all(), 'hide-drawings');
  expect([chart.api.now.allHidden, written(all())]).toEqual([true, ['✓ Hide all drawings']]);
  expect(groupsOf(chart, placeIn('price-axis'))).toEqual([]);
});

test('drawings that nobody may change have no items', () => {
  const drawings = (canChange: boolean) => ({ canChange, find: () => ({}) }) as unknown as ChartDrawings;
  const count = (canChange: boolean) => menuItems(drawings(canChange), (text) => text, 'a', undefined).length;
  expect([count(true), count(false)]).toEqual([6, 0]);
});
