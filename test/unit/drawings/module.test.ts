import { expect, test, vi } from 'vitest';
import { defineDrawing, drawings, trendLine } from '../../../src/drawings.ts';
import type { ChartDrawings } from '../../../src/drawings/chart/chart-drawings.ts';
import { goToDrawing } from '../../../src/drawings/go-to.ts';
import { plain } from '../../../src/json.ts';
import { language } from '../../../src/i18n.ts';
import { pl } from '../../../src/i18n/pl.ts';
import type { TradingHours } from '../../../src/types.ts';
import { pickable } from '../../helpers/pickable.ts';
import { DrawingChart } from '../../helpers/drawings/drawn.ts';
import { at, LINE, sceneOf, TIMES } from '../../helpers/drawings/frames.ts';
import { readColor } from '../../helpers/read-color.ts';

// The real one reads the pixel of a canvas.
vi.mock('../../../src/render/css-color.ts', () => ({ cssColors: () => readColor }));

function withLine(...parts: ConstructorParameters<typeof DrawingChart>) {
  const chart = new DrawingChart(...parts);
  const { key } = chart.api.add({ tool: 'trend-line', points: LINE });
  chart.paint();
  return { chart, key };
}
const pointsOf = (chart: DrawingChart, i = 0) => chart.api.now.drawings[i]!.drawing.points;

test('a click selects a line, one beside it changes nothing there, and Delete or Backspace removes it', () => {
  for (const name of ['Delete', 'Backspace']) {
    const { chart, key } = withLine();
    expect([chart.key(name), chart.lines.length]).toEqual([false, 1]);
    chart.click(495, 172); // 7 px below the line
    expect(chart.api.now.selected).toBeNull();
    chart.click(495, 166);
    expect([chart.api.now.selected, chart.lines.length]).toEqual([key, 5]);
    expect([chart.key(name, { metaKey: true }), chart.key('a'), chart.key(name)]).toEqual([false, false, true]);
    expect([chart.api.now, chart.lines]).toEqual([
      { tool: null, points: 0, selected: null, drawings: [], canUndo: true, canRedo: false, allHidden: false },
      [],
    ]);
  }
});

test('with a finger 12 px beside it, and its handles are larger then', () => {
  const { chart, key } = withLine();
  chart.click(495, 164.25 + 14.5, true);
  expect(chart.api.now.selected).toBeNull();
  chart.click(495, 164.25 + 12.5, true);
  expect(chart.api.now.selected).toBe(key);
  expect(Math.max(...chart.lines.map(({ width }) => width))).toBe(25.5);
});

test('a drag on a line that is not selected moves the chart, on a selected one the line, stored once at the end', () => {
  const { chart } = withLine();
  chart.press(495, 164);
  expect(chart.drag([495, 100])).toBe(true);
  chart.click(495, 164);
  const { saved } = chart;
  chart.press(495, 164);
  expect(chart.drag([505, 149], [475, 149])).toBe(false);
  expect([chart.saved === saved, chart.lines[0]!.points.map(Math.round)]).toEqual([true, [425, 176, 525, 123]]);
  chart.release(475, 149);
  expect(pointsOf(chart).map(({ time, price }) => [(time - TIMES[0]!) / 3_600_000, price])).toEqual([
    [87, 48.3],
    [97, 51.8],
  ]);
});

test('a handle goes before the line, also with a finger 20 px beside it', () => {
  const { chart } = withLine();
  chart.click(545, 138, true);
  chart.press(562, 128, true);
  chart.drag([552, 113]);
  chart.release(552, 113);
  expect(pointsOf(chart)).toEqual([LINE[0], { ...LINE[1], time: TIMES[98], price: 51.8 }]);
});

test('Escape in a drag: the picture of before, and nothing is stored', () => {
  const { chart, key } = withLine();
  chart.click(495, 164);
  const { saved, lines } = chart;
  chart.press(495, 164);
  chart.drag([525, 100]);
  chart.cancel('escape');
  chart.release(525, 100);
  expect([chart.saved === saved, chart.lines, chart.api.now.selected]).toEqual([true, lines, key]);
});

test('released where it began: nothing new is stored', () => {
  const { chart } = withLine();
  chart.click(495, 164);
  const { saved } = chart;
  chart.pull([495, 164], [520, 100], [495, 164]);
  expect(chart.saved).toBe(saved);
});

test('a line that goes between the press and the drag, or in the middle of it, stays away', () => {
  for (const isHeld of [false, true]) {
    const { chart, key } = withLine();
    chart.click(495, 164);
    chart.press(495, 164);
    if (isHeld) {
      chart.drag([505, 150]);
    }
    chart.api.remove(key);
    chart.drag([525, 100]);
    chart.release(525, 100);
    expect([chart.api.now.drawings, chart.lines, chart.api.now.selected, chart.errors]).toEqual([[], [], null, []]);
  }
});

test('what is selected in another module ends the selection, and the other way round', () => {
  const { chart, key } = withLine();
  chart.api.select(key);
  let lost = 0;
  chart.takeSelection(() => void lost++);
  expect(chart.api.now.selected).toBeNull();
  chart.api.select(key);
  chart.api.select(null);
  expect([lost, chart.selection.lose()]).toEqual([1, false]);
});

test('what is stored goes through JSON into another chart, and an entry that nobody can read stays stored', () => {
  const { chart, key } = withLine();
  const text = JSON.parse(JSON.stringify(chart.saved)) as { person: { drawings: { all: object[] } } };
  text.person.drawings.all.unshift(
    { key: 'x', symbolId: 'ACME', tool: 'trend-line', points: [{ time: null }], inputs: {} },
    { key: 'y', symbolId: 'ACME', tool: 'of-later', points: LINE, inputs: { a: 1 } },
  );
  const next = new DrawingChart();
  next.host.kept.replace(plain(text) as object)();
  next.paint();
  expect(next.api.now.drawings.map(({ drawing }) => drawing)).toEqual([chart.api.now.drawings[0]!.drawing]);
  next.api.remove(key);
  expect(next.saved).toEqual({ person: { drawings: { all: text.person.drawings.all.slice(0, 2) } } });
});

test('a setting that does not fit any more is drawn with its default, and stays', () => {
  const chart = new DrawingChart();
  const entry = {
    key: 'a',
    symbolId: 'ACME',
    tool: 'trend-line',
    points: LINE,
    inputs: { color: '#ff8800', width: 99, gone: 1 },
  };
  chart.host.kept.replace(plain({ person: { drawings: { all: [entry] } } }) as object)();
  chart.paint();
  expect(chart.lines).toMatchObject([{ width: 2, color: '#ff8800' }]);
  expect(chart.api.now.drawings[0]!.drawing.inputs).toEqual(entry.inputs);
});

test('another symbol: none are there and none is selected. Back again: they are there', () => {
  const { chart, key } = withLine();
  chart.api.select(key);
  const { info } = chart.state.current;
  chart.state.set({ ...chart.state.current, symbol: 'OTHER', info: null });
  expect(chart.api.now).toEqual({
    tool: null,
    points: 0,
    selected: null,
    drawings: [],
    canUndo: false,
    canRedo: false,
    allHidden: false,
  });
  expect(() => chart.api.add({ tool: 'trend-line', points: LINE })).toThrow('symbol is not known');
  chart.state.set({ ...chart.state.current, info: { ...info!, id: 'OTHER' } });
  expect(chart.api.now.drawings).toEqual([]);
  chart.state.set({ ...chart.state.current, symbol: 'ACME', info });
  expect(chart.api.now.drawings).toHaveLength(1);
});

test('another interval loads: the line stays selected, and the state is the same object', () => {
  const { chart, key } = withLine();
  chart.api.select(key);
  const { now: state } = chart.api;
  chart.state.set({ ...chart.state.current, interval: '1D', info: null });
  chart.paint();
  expect(chart.api.now).toBe(state);
  expect(
    chart.api.add({ tool: 'trend-line', points: LINE.map(({ time, price }) => ({ time, price })) as never }),
  ).toMatchObject({ symbolId: 'ACME', tool: 'trend-line' });
  expect(pointsOf(chart)[0]!.interval).toBe('1D');
});

test('a line that begins before the bars asks for older ones, for five pages at most', () => {
  const { chart } = withLine();
  expect(chart.history).toBe(0);
  chart.api.add({ tool: 'trend-line', points: [{ ...LINE[0], time: TIMES[0]! - 1e12 }, LINE[1]] });
  for (let older = 0; older < 500; older += 100) {
    chart.paint({ older });
    chart.paint();
    expect([older, chart.history > 0, chart.lines.length]).toEqual([older, true, 1]);
  }
  expect(chart.note('drawings-missing')).toBeNull();
  chart.paint({ older: 500 });
  expect([chart.history, chart.note('drawings-missing')]).toEqual([0, 'Drawings that start earlier: 1']);
  // One that ends before the bars needs none, unless it goes on.
  const far = LINE.map((point) => ({ ...point, time: point.time - 1e11 })) as unknown as typeof LINE;
  const other = new DrawingChart();
  other.api.add({ tool: 'trend-line', points: far });
  other.paint();
  expect(other.history).toBe(0);
  other.api.add({ tool: 'trend-line', points: far, inputs: { extend: 'right' } });
  other.paint();
  expect([other.history > 0, other.note('drawings-missing')]).toEqual([true, null]);
  other.isComplete = true;
  other.paint();
  expect(other.note('drawings-missing')).toBe('Drawings that start earlier: 1');
});

/** The market opens at 09:30, and the first of these days is the first one it ever had. */
const OPENED = [21, 22, 23].flatMap((day) => ['09', '10', '11'].map((hour) => at(`2026-12-${day}T${hour}:30`)));
const FROM_THE_FIRST_DAY = [
  { time: at('2026-12-21T00:00'), price: 45, interval: '1D' },
  { time: at('2026-12-23T00:00'), price: 55, interval: '1D' },
] as const;

test('a line from the first day of trading stands on hours once the whole history is loaded', () => {
  const chart = new DrawingChart();
  chart.api.add({ tool: 'trend-line', points: FROM_THE_FIRST_DAY });
  chart.paint({ times: OPENED });
  // Older bars could still come, and one of them could be of that day.
  expect([chart.lines.length, chart.history > 0]).toEqual([0, true]);
  chart.isComplete = true;
  chart.paint();
  // Bar 0 of 9 stands at x 465. It is dotted, as every day is on hours.
  expect(chart.lines[0]!.points.slice(0, 2).map(Math.round)).toEqual([465, 225]);
  expect([chart.lines.length, chart.history, chart.note('drawings-missing')]).toEqual([1, 0, null]);
});

test('"Show on the chart" of a line from the first day asks for its first bar', async () => {
  const asked: unknown[] = [];
  const show = async (_: unknown, { from }: { from?: number }) => {
    asked.push(from);
    return true;
  };
  const inList = {
    scene: sceneOf({ times: OPENED, complete: true }),
    find: () => ({ points: FROM_THE_FIRST_DAY }),
    toolOf: () => trendLine,
  } as unknown as ChartDrawings;
  expect(await goToDrawing({ show } as Parameters<typeof goToDrawing>[0], inList, 'key')).toBe(true);
  expect(asked).toEqual([OPENED[0]]);
});

test('a point of the first day that is set stays the start while drawing on hours', () => {
  const chart = new DrawingChart();
  chart.isComplete = true;
  chart.state.set({ ...chart.state.current, interval: '1D' });
  chart.paint({ interval: '1D', times: [21, 22, 23].map((day) => at(`2026-12-${day}T00:00`)) });
  chart.pick('trend-line');
  const { x, y } = { x: sceneOf({ interval: '1D', times: TIMES.slice(0, 3) }).frame.x(0), y: 150 };
  chart.click(x, y);
  chart.state.set({ ...chart.state.current, interval: '1h' });
  chart.paint({ interval: '1h', times: OPENED });
  const first = sceneOf({ times: OPENED }).frame.x(0);
  // The same place again is the second click of a double click, and no line.
  chart.click(first, y);
  expect(chart.api.now).toMatchObject({ points: 1, drawings: [] });
  chart.click(first + 30, y);
  expect(pointsOf(chart).map(({ time }) => time)).toEqual([at('2026-12-21T00:00'), OPENED[3]]);
});

test('a line from a Sunday stands on the week that begins with it, also while it is drawn', () => {
  const day = ['10:00-15:00'];
  const weeks = [6, 13, 20].map((date) => at(`2026-12-${String(date).padStart(2, '0')}T00:00`));
  const xOfSunday = (hours?: TradingHours) => {
    const chart = new DrawingChart();
    chart.hours = hours;
    chart.api.add({
      tool: 'trend-line',
      points: [
        { time: weeks[1]!, price: 45, interval: '1D' },
        { time: weeks[2]!, price: 55, interval: '1W' },
      ],
    });
    chart.paint({ interval: '1W', times: weeks });
    return Math.round(chart.lines[0]!.points[0]!);
  };
  // 10 px per bar.
  expect(xOfSunday({ week: { sun: day, mon: day } }) - xOfSunday()).toBe(10);
  expect(xOfSunday('24/7')).toBe(xOfSunday());

  const chart = new DrawingChart();
  chart.hours = { week: { sun: day, mon: day } };
  chart.state.set({ ...chart.state.current, interval: '1D' });
  const days = [13, 14, 15].map((date) => at(`2026-12-${date}T00:00`));
  chart.paint({ interval: '1D', times: days });
  chart.pick('trend-line');
  chart.click(sceneOf({ interval: '1D', times: days }).frame.x(0), 150);
  chart.state.set({ ...chart.state.current, interval: '1W' });
  chart.paint({ interval: '1W', times: weeks });
  // The same bar again is the second click of a double click, and no line.
  chart.click(sceneOf({ interval: '1W', times: weeks }).frame.x(1), 150);
  expect(chart.api.now).toMatchObject({ points: 1, drawings: [] });
});

test('a tool that fails costs its own drawings, and is told once', () => {
  const broken = defineDrawing({
    id: 'broken',
    name: 'Broken',
    points: 2,
    inputs: {},
    shapes() {
      throw new Error('no');
    },
  });
  const { chart } = withLine({ available: [trendLine, broken] });
  chart.api.add({ tool: 'broken', points: LINE });
  chart.paint();
  chart.paint();
  expect([chart.lines.length, chart.host.failed]).toEqual([1, []]);
  expect(chart.errors.map(({ message }) => message)).toEqual([expect.stringContaining('The tool "broken" failed: no')]);
});

test('what does not fit throws and changes nothing', () => {
  const chart = new DrawingChart();
  const add = (drawing: object) => () => chart.api.add(drawing as never);
  expect(add({ tool: 'ray', points: LINE })).toThrow('there is no tool "ray". There are: trend-line');
  expect(add({ tool: 'trend-line', points: LINE.slice(1) })).toThrow('needs 2 points');
  expect(add({ tool: 'trend-line', points: [LINE[0], { ...LINE[1], price: NaN }] })).toThrow('needs 2 points');
  // Nanoseconds.
  expect(add({ tool: 'trend-line', points: [LINE[0], { ...LINE[1], time: 1.7e18 }] })).toThrow('needs 2 points');
  expect(add({ tool: 'trend-line', points: LINE, inputs: { width: 0 } })).toThrow('"width"');
  expect(() => chart.api.select('x')).toThrow('there is no drawing "x"');
  expect(() => chart.api.use('ray')).toThrow('there is no tool');
  expect(chart.saved).toEqual({});
  expect(() => drawings({} as never)).toThrow('"available" must be a list of tools');
  expect(() => drawings({ available: [trendLine, trendLine] })).toThrow('"trend-line" is in "available" twice');
  expect(() => drawings({ available: [], color: 1 } as never)).toThrow('unknown option "color"');
  expect(() => chart.api.update({ place: 'side' as never })).toThrow('"place"');
});

test('a tool that is taken out turns off, and its lines are kept and not shown', () => {
  const { chart } = withLine();
  chart.pick('trend-line');
  chart.api.update({ available: [] });
  chart.paint();
  expect([chart.isTaken, chart.lines, chart.api.now.drawings]).toEqual([false, [], []]);
  chart.api.update({ available: [trendLine] });
  expect(chart.api.now.drawings).toHaveLength(1);
});

test('the name is in the language of the chart, and a listener that throws is reported', () => {
  const module = drawings({ available: [trendLine], controls: false });
  const { chart } = withLine({}, module);
  const heard: string[] = [];
  chart.api.watch(() => {
    throw new Error('of the page');
  });
  chart.api.watch(() => void heard.push(chart.api.now.drawings[0]!.name));
  chart.host.set([module, language(pl)]);
  expect(heard).toEqual(['Trend line', 'Linia trendu']);
  const layer = chart.host.panes[0]!.layers.at(-1);
  const [hit] = [
    layer!.hit!(
      { x: 495, y: 164, value: 0, reach: 6, touch: false, index: 0, shift: false, ctrl: false, alt: false },
      undefined as never,
    ),
  ].flat();
  expect(hit!.title).toBe('Linia trendu, od $47.3 do $50.8');
  chart.api.remove(chart.api.now.drawings[0]!.drawing.key);
  expect([hit!.title, chart.errors.length > 0]).toEqual([undefined, true]);
});

test('an order under the pointer wins, and next to one nothing is picked or moved silently', () => {
  const { chart, key } = withLine();
  const module = chart.api;
  chart.api.select(key);
  const orders = pickable([{ name: 'order', value: 49.05, title: 'Order', guarded: true }]);
  chart.host.set([...chart.modules, orders]);
  chart.paint();
  expect(chart.api).toBe(module);
  // Bar 94: the line and the order are at the same height.
  chart.pull([495, 164], [520, 100]);
  expect([pointsOf(chart), orders.seen]).toEqual([LINE, []]);
  chart.click(495, 164);
  expect([chart.lists, orders.seen]).toEqual([1, []]);
  // Away from the order the line is picked as ever.
  chart.click(465, 180);
  expect(chart.lists).toBe(1);
});
