// A chart that does not have the tools of some drawings, as an older version or another page of the same trader.
import { expect, test, vi } from 'vitest';
import * as ours from '../../../src/drawings.ts';
import { drawings, trendLine, type AnyTool, type StoredDrawing } from '../../../src/drawings.ts';
import { DrawingChart } from '../../helpers/drawings/drawn.ts';
import { TIMES } from '../../helpers/drawings/frames.ts';
import { readColor } from '../../helpers/read-color.ts';

vi.mock('../../../src/render/css-color.ts', () => ({ cssColors: () => readColor }));

const tools = Object.values(ours).flatMap((each) => ('shapes' in each ? [each as AnyTool] : []));
const storedIn = (chart: DrawingChart) =>
  (JSON.parse(JSON.stringify(chart.saved)) as { person: { drawings: { all: StoredDrawing[] } } }).person.drawings.all;

/** One of each tool. */
function drawAll(chart: DrawingChart): void {
  for (const { id, points } of tools) {
    const places = Array.from({ length: points as number }, (_, i) => ({
      time: TIMES[60 + 4 * i]!,
      price: 50 + (i % 2),
      interval: '1h',
    }));
    chart.api.add({ tool: id, points: places } as never);
  }
}

/** What somebody does with the only drawing that they see: change it, take that back, delete all, and draw a new one. */
function work(chart: DrawingChart): void {
  const [{ drawing }] = chart.api.now.drawings as [(typeof chart.api.now.drawings)[number]];
  expect(chart.api.now.drawings.map((each) => each.drawing.tool)).toEqual(['trend-line']);
  chart.api.change(drawing, { inputs: { width: 5 } });
  chart.api.undo();
  chart.api.hideAll(true);
  chart.api.hideAll(false);
  chart.api.removeAll();
  expect(chart.api.now.drawings).toEqual([]);
  chart.pick('trend-line');
  chart.click(300, 100);
  chart.click(400, 150);
}

const others = (all: readonly StoredDrawing[]) => all.filter(({ tool }) => tool !== 'trend-line');

test('the settings of a chart with all tools, in one that only has trend lines, and back', () => {
  const all = new DrawingChart({ available: tools });
  drawAll(all);
  const before = storedIn(all);
  expect(before).toHaveLength(tools.length);

  const few = new DrawingChart({ available: [trendLine] });
  few.host.kept.replace(JSON.parse(JSON.stringify(all.saved)))();
  few.paint();
  work(few);
  expect(others(storedIn(few))).toEqual(others(before));

  const again = new DrawingChart({ available: tools });
  again.host.kept.replace(JSON.parse(JSON.stringify(few.saved)))();
  again.paint();
  expect(again.api.now.drawings).toHaveLength(tools.length);
});

test('two charts of one page with the same drawings, and one of them only has trend lines', () => {
  const module = drawings({ available: tools, controls: false, magnet: false });
  const [all, few] = [new DrawingChart({}, module), new DrawingChart({}, module)];
  few.api.update({ available: [trendLine] });
  drawAll(all);
  few.paint();
  const before = storedIn(all);
  work(few);
  all.paint();
  expect(others(storedIn(all))).toEqual(others(before));
  expect(all.api.now.drawings).toHaveLength(tools.length);
});
