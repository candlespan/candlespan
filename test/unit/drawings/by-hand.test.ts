// The use of a tool, where the keys, the mouse and a finger meet.
import { expect, test, vi } from 'vitest';
import { channel, horizontalLine, trendLine } from '../../../src/drawings.ts';
import { DrawingChart } from '../../helpers/drawings/drawn.ts';
import { TIMES } from '../../helpers/drawings/frames.ts';
import { readColor } from '../../helpers/read-color.ts';

vi.mock('../../../src/render/css-color.ts', () => ({ cssColors: () => readColor }));

const withTool = (tool = 'trend-line') => {
  const chart = new DrawingChart({ available: [trendLine, horizontalLine, channel] });
  chart.pick(tool);
  return chart;
};
const pointsOf = (chart: DrawingChart, i = 0) =>
  chart.api.now.drawings[i]!.drawing.points.map(({ time, price }) => [TIMES.indexOf(time), price]);

test('Enter sets the point where the mouse is, and a mouse that clicks counts where it is, not where the keys were', () => {
  const chart = withTool();
  chart.key('Enter');
  expect(chart.api.now.points).toBe(0);
  chart.over(445, 190.5);
  chart.key('Enter');
  expect(chart.api.now.points).toBe(1);
  chart.key('ArrowUp');
  chart.key('ArrowLeft', { shiftKey: true });
  chart.click(545, 138);
  expect(pointsOf(chart)).toEqual([
    [89, 47.3],
    [99, 50.8],
  ]);
});

test('the keys move the crosshair to the edge of the plot and not out of it', () => {
  const chart = withTool('horizontal-line');
  chart.over(445, 7);
  for (let i = 0; i < 3; i++) {
    chart.key('ArrowUp', { shiftKey: true });
  }
  chart.key('ArrowUp');
  chart.key('Enter');
  const [[index, price] = []] = pointsOf(chart);
  expect([index, price! > 59.4, price! <= 60]).toEqual([89, true, true]);
});

test('a tool with three points takes no drag: the chart moves', () => {
  const chart = withTool('channel');
  chart.press(300, 100);
  expect(chart.drag([350, 120])).toBe(true);
  expect(chart.api.now).toMatchObject({ tool: 'channel', points: 0 });
});

test('a tool that ends while a finger aims takes its hint away', () => {
  const chart = withTool();
  chart.press(200, 250, true);
  chart.drag([150, 220]);
  chart.release(150, 220);
  expect(chart.said).toBe('Tap anywhere to set the point');
  chart.pick(null);
  expect(chart.said).toBeUndefined();
});

test('a redo in the middle of a line takes back none of its points', () => {
  const chart = withTool();
  chart.click(300, 100);
  chart.api.redo();
  expect(chart.api.now.points).toBe(1);
  expect(chart.api.now.canUndo).toBe(true);
  chart.api.undo();
  expect(chart.api.now).toMatchObject({ points: 0, canUndo: false });
});

test('a tool that is kept draws one after the other', () => {
  const chart = new DrawingChart();
  chart.host.kept.replace({ person: { drawings: { keep: true } } })();
  chart.pick('trend-line');
  chart.pull([445, 190.5], [545, 138]);
  chart.pull([445, 150], [545, 100]);
  expect([chart.api.now.drawings.length, chart.api.now.tool]).toEqual([2, 'trend-line']);
});

test('the keys take the crosshair of the chart with them, and the mouse gets it back', () => {
  const chart = withTool();
  chart.over(445, 190.5);
  expect(chart.cross).toBeUndefined();
  chart.key('ArrowRight');
  chart.key('ArrowUp');
  expect([chart.cross!.x, Math.round(chart.cross!.y)]).toEqual([455, 189]);
  chart.over(300, 100);
  expect(chart.cross).toBeUndefined();
});

test('the first point has left the picture meanwhile: the keys begin at the edge next to it', () => {
  const chart = withTool();
  chart.over(545, 138);
  chart.click(545, 138);
  chart.over(545, 138);
  chart.leave();
  chart.paint({ times: Array.from({ length: 200 }, (_, i) => TIMES[0]! + i * 3_600_000) });
  chart.key('ArrowRight');
  const { x, y } = chart.cross!;
  expect([x, Math.round(y)]).toEqual([15, 138]);
});

test('a tool that is picked while another symbol loads takes no point of the one before, and draws once the bars are there', () => {
  const chart = withTool();
  chart.pick(null);
  const { info } = chart.state.current;
  chart.state.set({ ...chart.state.current, symbol: 'NEXT', info: null, status: 'loading' });
  // Without a frame: the chart draws none before the bars.
  const press = (key: string, changes = {}) => chart.keys.take({ key, ...changes } as KeyboardEvent);
  expect(press('˙', { altKey: true, code: 'KeyH' })).toBe(true);
  press('ArrowUp');
  press('Enter');
  expect(chart.errors).toEqual([]);
  expect(chart.api.now).toMatchObject({ tool: 'horizontal-line', drawings: [] });
  chart.state.set({ ...chart.state.current, info: { ...info!, id: 'NEXT' }, status: 'ready' });
  chart.paint({ close: 45 });
  chart.key('ArrowUp');
  chart.key('Enter');
  expect(chart.api.now.drawings[0]!.drawing).toMatchObject({ symbolId: 'NEXT', points: [{ price: 45.07 }] });
});

test('nor does one that is picked when the same ticker has turned out to be another symbol, as with another datafeed', () => {
  const chart = withTool();
  chart.pick(null);
  const { info } = chart.state.current;
  chart.state.set({ ...chart.state.current, info: null, status: 'loading' });
  chart.state.set({ ...chart.state.current, info: { ...info!, id: 'OTHER' }, status: 'ready' });
  const press = (key: string, changes = {}) => chart.keys.take({ key, ...changes } as KeyboardEvent);
  press('˙', { altKey: true, code: 'KeyH' });
  press('ArrowUp');
  press('Enter');
  expect(chart.api.now).toMatchObject({ tool: 'horizontal-line', drawings: [] });
});

test('with the keys a line goes to the next bar also where bars are narrow, and Enter twice at one place is still one point', () => {
  const chart = new DrawingChart({ available: [trendLine] });
  chart.paint({ barWidth: 3 });
  chart.pick('trend-line');
  chart.key('ArrowLeft');
  chart.key('Enter');
  chart.key('Enter');
  expect(chart.api.now).toMatchObject({ tool: 'trend-line', points: 1 });
  chart.key('ArrowLeft');
  chart.key('Enter');
  expect(chart.api.now.drawings[0]!.drawing.points.map(({ time }) => TIMES.indexOf(time))).toEqual([98, 97]);
});
