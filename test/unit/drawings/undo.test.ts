import { expect, test, vi } from 'vitest';
import { drawings, trendLine, verticalLine } from '../../../src/drawings.ts';
import { DrawingChart } from '../../helpers/drawings/drawn.ts';
import { LINE, TIMES } from '../../helpers/drawings/frames.ts';
import { readColor } from '../../helpers/read-color.ts';

// The real one reads the pixel of a canvas.
vi.mock('../../../src/render/css-color.ts', () => ({ cssColors: () => readColor }));

const add = ({ api }: DrawingChart) => api.add({ tool: 'trend-line', points: LINE }).key;
const drawingsOf = ({ api }: DrawingChart) => api.now.drawings.map(({ drawing }) => drawing);
const can = ({ api: { now: state } }: DrawingChart) => [state.canUndo, state.canRedo];
const CTRL = { ctrlKey: true };

test('a line that was drawn, moved and deleted: all of it back, and forward again', () => {
  const chart = new DrawingChart();
  chart.pick('trend-line');
  chart.pull([445, 190.5], [545, 138]);
  chart.pull([495, 164], [475, 164]);
  const [moved] = drawingsOf(chart);
  chart.key('Delete');
  expect([drawingsOf(chart), can(chart)]).toEqual([[], [true, false]]);

  expect(chart.key('z', CTRL)).toBe(true);
  expect([drawingsOf(chart), chart.api.now.selected]).toEqual([[moved], moved!.key]);
  chart.key('z', { metaKey: true });
  expect(drawingsOf(chart)[0]!.points).toEqual(LINE);
  chart.key('z', CTRL);
  expect([drawingsOf(chart), can(chart), chart.key('z', CTRL)]).toEqual([[], [false, true], false]);

  chart.key('Z', { ...CTRL, shiftKey: true });
  chart.key('y', CTRL);
  expect(drawingsOf(chart)).toEqual([moved]);
  chart.api.redo();
  expect([drawingsOf(chart), can(chart)]).toEqual([[], [true, false]]);
});

test('the undo with a Russian keyboard, and with a German one, where Z and Y change their places', () => {
  const chart = new DrawingChart();
  add(chart);
  const after = (key: string, code: string, changes = {}) => {
    chart.key(key, { ...CTRL, code, ...changes });
    return drawingsOf(chart).length;
  };
  expect([after('я', 'KeyZ'), after('Я', 'KeyZ', { shiftKey: true })]).toEqual([0, 1]);
  expect([after('я', 'KeyZ'), after('н', 'KeyY')]).toEqual([0, 1]);
  expect([after('y', 'KeyZ'), after('z', 'KeyY'), after('y', 'KeyZ')]).toEqual([1, 0, 1]);
});

test('a deleted line comes back to its place, and a new change ends the way forward', () => {
  const chart = new DrawingChart();
  const [one, two, three] = [add(chart), add(chart), add(chart)];
  chart.api.remove(two);
  chart.api.undo();
  expect(drawingsOf(chart).map(({ key }) => key)).toEqual([three, two, one]);
  chart.api.change(one, { inputs: { width: 3 } });
  expect(can(chart)).toEqual([true, false]);
});

test.each<[string, (chart: DrawingChart, key: string) => void]>([
  ['an arrow key that it cannot follow', (chart) => chart.key('ArrowUp')],
  ['a drag that it cannot follow', (chart) => chart.pull([455, 150], [455, 100])],
  ['a drag that ends where it began', (chart) => chart.pull([455, 150], [495, 150], [455, 150])],
  ['the same width', ({ api }, key) => api.change(key, { inputs: { width: 2 } })],
  ['no lock and no limit', ({ api }, key) => api.change(key, { locked: false, upTo: null })],
  ['the prices of now', ({ api }, key) => api.keepPrices(key)],
])('%s changes nothing: it is no step, and leaves the way forward', (_, change) => {
  const chart = new DrawingChart({ available: [verticalLine] });
  const { key } = chart.api.add({ tool: 'vertical-line', points: [{ time: TIMES[90]!, price: 50 }] });
  chart.api.change(key, { inputs: { width: 4 } });
  chart.api.undo();
  chart.paint();
  const { saved } = chart;
  change(chart, key);
  expect([can(chart), chart.saved === saved]).toEqual([[true, true], true]);
  chart.api.redo();
  expect(drawingsOf(chart)[0]!.inputs.width).toBe(4);
});

test('`change` changes only what is named, and throws for what does not fit', () => {
  const chart = new DrawingChart();
  const key = add(chart);
  const [before] = drawingsOf(chart);
  chart.api.change(key, { inputs: { style: 'dashed' } });
  chart.api.change(key, { points: [LINE[0], { ...LINE[1], price: 51 }] });
  expect(drawingsOf(chart)).toEqual([
    { ...before, points: [LINE[0], { ...LINE[1], price: 51 }], inputs: { ...before!.inputs, style: 'dashed' } },
  ]);
  expect(() => chart.api.change(key, { inputs: { width: 0 } })).toThrow('"width"');
  expect(() => chart.api.change(key, { points: [LINE[0]] })).toThrow('needs 2 points');
  // It would be stored, and left out when it is read.
  expect(() => chart.api.change(key, { points: [LINE[0], { ...LINE[1], interval: '0m' as never }] })).toThrow(
    'interval',
  );
  expect(() => chart.api.change('x', {})).toThrow('no drawing "x"');
});

test('in the middle of a line it takes back the point, and not the line before', () => {
  const chart = new DrawingChart();
  add(chart);
  chart.pick('trend-line');
  chart.click(300, 100);
  chart.key('z', CTRL);
  expect(chart.api.now).toMatchObject({ tool: 'trend-line', points: 0 });
  expect(drawingsOf(chart)).toHaveLength(1);
});

/** Two charts of one page, with the same line. */
function twoCharts() {
  const module = drawings({ available: [trendLine], controls: false, magnet: false });
  const [one, two] = [new DrawingChart({}, module), new DrawingChart({}, module)];
  const key = add(one);
  one.paint();
  two.paint();
  return { one, two, key };
}

test('a line that was changed on another chart since stays as it is', () => {
  const { one, two, key } = twoCharts();
  two.api.change(key, { inputs: { width: 5 } });
  one.api.undo();
  expect([drawingsOf(one)[0]!.inputs.width, can(one)]).toEqual([5, [false, false]]);
});

test('another chart has moved or locked the line in the middle of a drag: what it did counts', () => {
  const higher = LINE.map((point) => ({ ...point, price: point.price + 1 }));
  for (const change of [{ points: higher }, { locked: true }]) {
    const { one, two, key } = twoCharts();
    one.click(495, 164);
    one.press(495, 164);
    one.drag([495, 120]);
    two.api.change(key, change);
    one.release(495, 120);
    expect(drawingsOf(one)).toEqual(drawingsOf(two));
    expect(drawingsOf(one)[0]).toMatchObject({ points: LINE, ...change });
  }
});

test('in the middle of a drag another chart has changed only the color: the line is moved and has it', () => {
  const { one, two, key } = twoCharts();
  one.click(495, 164);
  one.press(495, 164);
  one.drag([495, 149]);
  two.api.change(key, { inputs: { color: '#ff0000' } });
  one.release(495, 149);
  expect(drawingsOf(two)[0]).toMatchObject({
    points: LINE.map(({ price }) => ({ price: price + 1 })),
    inputs: { color: '#ff0000' },
  });
});

test('opened settings are another start: an undo brings nothing into them', () => {
  const chart = new DrawingChart();
  chart.api.remove(add(chart));
  expect(can(chart)).toEqual([true, false]);
  chart.host.kept.replace({})();
  expect(can(chart)).toEqual([false, false]);
  chart.api.undo();
  expect(drawingsOf(chart)).toEqual([]);
});

test('another symbol has its own, and 100 steps are kept', () => {
  const chart = new DrawingChart();
  const key = add(chart);
  const { info } = chart.state.current;
  chart.state.set({ ...chart.state.current, symbol: 'OTHER', info: { ...info!, id: 'OTHER' } });
  expect(can(chart)).toEqual([false, false]);
  chart.state.set({ ...chart.state.current, symbol: 'ACME', info });
  expect(can(chart)).toEqual([true, false]);
  for (let i = 0; i < 105; i++) {
    chart.api.change(key, { inputs: { width: 1 + (i % 9) } });
  }
  let steps = 0;
  while (chart.api.now.canUndo) {
    chart.api.undo();
    steps++;
  }
  expect([steps, drawingsOf(chart).length]).toEqual([100, 1]);
});
