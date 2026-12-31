import { expect, test, vi } from 'vitest';
import type { DrawingsNow } from '../../../src/drawings.ts';
import { DrawingChart } from '../../helpers/drawings/drawn.ts';
import { at, LINE, TIMES } from '../../helpers/drawings/frames.ts';
import { readColor } from '../../helpers/read-color.ts';

// The real one reads the pixel of a canvas.
vi.mock('../../../src/render/css-color.ts', () => ({ cssColors: () => readColor }));

const pointsOf = ({ drawings }: DrawingsNow) => drawings.map(({ drawing }) => drawing.points);

/** The ends of what the last frame has painted as a line and not as a dot. */
const ends = ({ lines }: DrawingChart) =>
  lines
    .filter(({ points: [x0, y0, x1, y1] }) => x0 !== x1 || y0 !== y1)
    .map(({ points }) => points.map((value) => Math.round(value * 100) / 100));

const picked = (chart = new DrawingChart()) => {
  chart.pick('trend-line');
  return chart;
};

test('click, move, click: one line, the tool is off, the line is selected and not chosen', () => {
  const chart = picked();
  const heard: (string | number | null)[][] = [];
  chart.api.watch(() => {
    const { tool, points, selected, drawings } = chart.api.now;
    heard.push([tool, points, selected && 'one', drawings.length]);
  });
  chart.click(446, 191);
  chart.over(500, 150);
  expect(ends(chart)).toEqual([[445, 190.95, 505, 150]]);
  chart.over(545, 138);
  chart.click(545, 138);
  expect(pointsOf(chart.api.now)).toEqual([[{ ...LINE[0], price: 47.27 }, LINE[1]]]);
  expect(heard).toEqual([
    ['trend-line', 0, null, 0],
    ['trend-line', 1, null, 0],
    [null, 0, 'one', 1],
  ]);
  expect([chart.isTaken, chart.focused]).toEqual([false, 1]);
  // Beside an order a drag would move neither: the trader has not chosen this one.
  const layer = chart.host.panes[0]!.layers.at(-1);
  expect(
    layer!.hit!(
      { x: 500, y: 162, value: 0, reach: 6, touch: false, index: 0, shift: false, ctrl: false, alt: false },
      undefined as never,
    ),
  ).toMatchObject([{ selected: false, cursor: 'move' }]);
});

test('press, drag, release: the same line', () => {
  const chart = picked();
  chart.pull([445, 190.5], [500, 100], [545, 138]);
  expect([pointsOf(chart.api.now), chart.isTaken]).toEqual([[LINE], false]);
});

test('after the first point a drag moves the chart', () => {
  const chart = picked();
  chart.click(445, 190.5);
  chart.press(445, 190.5);
  expect([chart.drag([500, 100]), chart.api.now.points]).toEqual([true, 1]);
});

test('two taps: between them only the first point is seen', () => {
  const chart = picked();
  chart.click(445, 190.5, true);
  expect([ends(chart), chart.lines.length]).toEqual([[], 2]);
  chart.click(545, 138, true);
  expect(pointsOf(chart.api.now)).toEqual([LINE]);
});

test('Shift keeps the price of the point before', () => {
  const chart = picked();
  chart.press(445, 190.5);
  chart.drag([545, 100, { shift: true, ctrl: false, alt: false }]);
  expect(ends(chart)).toEqual([[445, 190.5, 545, 190.5]]);
});

test('the second click of a double click sets nothing, and a drag back to its start sets one point', () => {
  const chart = picked();
  chart.click(445, 190.5);
  chart.click(447, 189);
  expect([chart.api.now.points, chart.api.now.drawings]).toEqual([1, []]);
  const other = picked();
  other.pull([445, 190.5], [500, 100], [446, 190]);
  expect([other.api.now.points, other.api.now.drawings]).toEqual([1, []]);
});

test('the first drag is cancelled: no point, and the tool is on', () => {
  for (const reason of ['pointer', 'escape', 'interval'] as const) {
    const chart = picked();
    chart.press(445, 190.5);
    chart.drag([500, 100]);
    chart.cancel(reason);
    expect([chart.api.now.points, chart.api.now.tool, chart.isTaken, chart.lines]).toEqual([0, 'trend-line', true, []]);
  }
});

test('Escape, another symbol, the same button: the tool is off and nothing is stored', () => {
  for (const [what, end] of Object.entries<(chart: DrawingChart) => void>({
    escape: (chart) => chart.cancel('escape'),
    pick: (chart) => chart.pick(null),
    leaves: (chart) => chart.host.set([]),
  })) {
    for (const clicks of [0, 1]) {
      const chart = picked();
      const { api } = chart;
      if (clicks) {
        chart.click(445, 190.5);
      }
      end(chart);
      expect([what, chart.isTaken, chart.saved, chart.errors]).toEqual([what, false, {}, []]);
      if (what !== 'leaves') {
        expect(api.now).toMatchObject({ tool: null, points: 0 });
      }
    }
  }
});

test('older bars and another interval between the two clicks: the first point is as it was set', () => {
  const chart = picked();
  chart.click(445, 190.5);
  chart.paint({ older: 40 });
  chart.paint({ interval: '15m', times: Array.from({ length: 400 }, (_, i) => TIMES[0]! + i * 900_000) });
  chart.click(545, 138);
  // Bar 399 of 15m stands where bar 99 of an hour did.
  expect(pointsOf(chart.api.now)).toEqual([[LINE[0], { time: at('2026-12-25T03:45'), price: 50.8, interval: '15m' }]]);
});

test('right of the last bar the line is dotted until the bars are there', () => {
  const chart = picked();
  chart.pull([545, 138], [560, 120], [585, 100]);
  const dots = () => chart.lines.some(({ points }) => points.some(Number.isNaN));
  expect([pointsOf(chart.api.now)[0]![1]!.time, dots()]).toEqual([TIMES[99]! + 4 * 3_600_000, true]);
  chart.paint({ times: [...TIMES, ...[1, 2, 3, 4].map((hours) => TIMES[99]! + hours * 3_600_000)] });
  expect(dots()).toBe(false);
});

test('a listener that picks the tool again when it has ended keeps drawing', () => {
  const chart = picked();
  chart.api.watch(() => {
    if (chart.api.now.tool === null) {
      chart.api.use('trend-line');
    }
  });
  chart.pull([445, 190.5], [545, 138]);
  chart.pull([445, 150], [545, 100]);
  expect([chart.api.now.drawings.length, chart.isTaken]).toEqual([2, true]);
});

test('the page has fixed the drawings: nothing can be picked, moved or deleted', () => {
  const chart = new DrawingChart();
  chart.api.add({ tool: 'trend-line', points: LINE });
  // `fixed` counts from the page, so what the trader has drawn is not seen at all.
  chart.host.kept.setFixed(['drawings.all']);
  chart.pick('trend-line');
  expect([chart.isTaken, chart.api.now.drawings, chart.api.now.canUndo]).toEqual([false, [], false]);
  expect(() => chart.api.add({ tool: 'trend-line', points: LINE })).toThrow('fixed');
});

test('the page fixes the drawings in the middle of a line or of a drag: it ends, and nothing is stored', () => {
  const chart = picked();
  chart.click(445, 190.5);
  chart.host.kept.setFixed(['drawings.all']);
  expect([chart.isTaken, chart.api.now.tool, chart.api.now.points]).toEqual([false, null, 0]);
  chart.click(545, 138);
  chart.host.kept.setFixed([]);
  expect([chart.api.now.drawings, chart.saved, chart.errors]).toEqual([[], {}, []]);

  const { key } = chart.api.add({ tool: 'trend-line', points: LINE });
  chart.paint();
  chart.click(495, 164);
  chart.press(495, 164);
  chart.drag([520, 100]);
  const { saved } = chart;
  chart.host.kept.setFixed(['drawings.all']);
  chart.drag([530, 90]);
  chart.release(530, 90);
  expect([chart.lines, chart.api.now.selected, chart.errors]).toEqual([[], null, []]);
  chart.host.kept.setFixed([]);
  expect([chart.saved, chart.api.now.drawings[0]!.drawing.key]).toEqual([saved, key]);
});

test('another datafeed has another symbol under the same name: a line that was begun there ends', () => {
  const chart = picked();
  chart.click(300, 100);
  const { info } = chart.state.current;
  chart.state.set({ ...chart.state.current, info: { ...info!, id: 'ACME of another exchange' } });
  chart.paint();
  expect([chart.isTaken, chart.api.now.tool, chart.api.now.drawings]).toEqual([false, null, []]);
  // Known anew, but the same one.
  chart.pick('trend-line');
  chart.click(300, 100);
  chart.state.set({ ...chart.state.current, info: null });
  chart.state.set({ ...chart.state.current, info: { ...info!, id: 'ACME of another exchange' } });
  expect(chart.api.now).toMatchObject({ tool: 'trend-line', points: 1 });
});
