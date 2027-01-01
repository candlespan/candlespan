// Lock, hide, copy and delete all.
import { expect, test, vi } from 'vitest';
import { drawings, horizontalLine, trendLine, type StoredDrawing } from '../../../src/drawings.ts';
import { DrawingChart } from '../../helpers/drawings/drawn.ts';
import { LINE, TIMES } from '../../helpers/drawings/frames.ts';
import { readColor } from '../../helpers/read-color.ts';

vi.mock('../../../src/render/css-color.ts', () => ({ cssColors: () => readColor }));

function withLine() {
  const chart = new DrawingChart({ available: [trendLine, horizontalLine] });
  const { key } = chart.api.add({ tool: 'trend-line', points: LINE });
  chart.paint();
  return { chart, key };
}
const stored = ({ api }: DrawingChart, i = 0) => api.now.drawings[i]!.drawing;
const placesOf = (chart: DrawingChart, i = 0) =>
  stored(chart, i).points.map(({ time, price }) => [TIMES.indexOf(time), price]);

test('one that is locked can be selected and deleted, and neither a drag nor a key moves it', () => {
  const { chart, key } = withLine();
  chart.api.change(key, { locked: true });
  chart.click(495, 164);
  expect(chart.api.now.selected).toBe(key);
  chart.press(495, 164);
  expect(chart.drag([520, 100])).toBe(true);
  chart.press(445, 190);
  expect(chart.drag([420, 100])).toBe(true);
  expect(chart.key('ArrowUp')).toBe(false);
  expect(placesOf(chart)).toEqual([
    [89, 47.3],
    [99, 50.8],
  ]);
  chart.api.change(key, { inputs: { width: 4 } });
  expect(stored(chart)).toMatchObject({ locked: true, inputs: { width: 4 } });
  chart.api.change(key, { locked: false });
  expect('locked' in stored(chart)).toBe(false);
  chart.key('Delete');
  expect(chart.api.now.drawings).toEqual([]);
});

test('one that is hidden is seen only while it is selected, and the undo knows it', () => {
  const { chart, key } = withLine();
  chart.api.change(key, { hidden: true });
  chart.paint();
  expect([chart.lines.length, chart.api.now.drawings.length]).toEqual([0, 1]);
  chart.api.select(key);
  chart.paint();
  expect(chart.lines.length).toBeGreaterThan(0);
  chart.api.undo();
  expect(stored(chart).hidden).toBeUndefined();
  // What is stored by a later version of ours stays.
  expect(chart.saved).toMatchObject({ person: { drawings: { all: [{ key }] } } });
});

test('all hidden: only in this chart, and it stays on when a new one is drawn', () => {
  const { chart, key } = withLine();
  chart.api.hideAll(true);
  chart.paint();
  expect([chart.lines.length, chart.api.now.allHidden, JSON.stringify(chart.saved).includes('idden')]).toEqual([
    0,
    true,
    false,
  ]);
  const seen = () => (chart.paint(), chart.lines.length);
  const added = chart.api.add({ tool: 'horizontal-line', points: [{ time: TIMES[90]!, price: 44 }] });
  expect([seen(), chart.api.now.allHidden]).toEqual([1, true]);
  // One from before is seen while it is selected, as any that is hidden.
  chart.api.select(key);
  expect(chart.lines.length).toBeLessThan(seen());
  chart.api.select(null);
  expect(seen()).toBe(1);
  // It can be hidden by itself, and by the next "Hide all".
  chart.api.change(added, { hidden: true });
  expect(seen()).toBe(0);
  chart.api.change(added, { hidden: false });
  chart.api.hideAll(true);
  expect(seen()).toBe(0);
  chart.api.hideAll(false);
  expect(seen()).toBe(2);
});

test('the undo of "Lock all" is refused once another chart has changed one that it has locked', () => {
  const module = drawings({ available: [trendLine, horizontalLine], controls: false });
  const [one, two] = [new DrawingChart({}, module), new DrawingChart({}, module)];
  const [a, b] = [0, 1].map(() => one.api.add({ tool: 'trend-line', points: LINE })) as [StoredDrawing, StoredDrawing];
  one.api.change(a, { locked: true });
  one.api.lockAll(true);
  two.api.change(b, { inputs: { width: 5 } });
  one.api.undo();
  expect(one.api.now).toMatchObject({ canRedo: false, selected: null });
  expect(two.api.now.drawings.map(({ drawing }) => drawing.locked)).toEqual([true, true]);
});

test('a drawing whose tool is missing is not locked: nobody sees it', () => {
  const { chart, key } = withLine();
  chart.api.add({ tool: 'horizontal-line', points: [{ time: TIMES[90]!, price: 44 }] });
  chart.api.update({ available: [horizontalLine] });
  chart.api.lockAll(true);
  chart.api.update({ available: [trendLine, horizontalLine] });
  const locked = chart.api.now.drawings.filter(({ drawing }) => drawing.locked);
  expect(locked.map(({ drawing }) => drawing.key)).not.toContain(key);
  expect(locked).toHaveLength(1);
});

test('all locked, and all unlocked, each in one step of the undo', () => {
  const { chart, key } = withLine();
  const other = chart.api.add({ tool: 'horizontal-line', points: [{ time: TIMES[90]!, price: 44 }] });
  const locked = () => chart.api.now.drawings.map(({ drawing }) => drawing.locked);
  chart.api.change(key, { locked: true });
  chart.api.lockAll(true);
  expect(locked()).toEqual([true, true]);
  chart.api.undo();
  expect(locked()).toEqual([undefined, true]);
  chart.api.redo();
  chart.api.lockAll(false);
  expect(locked()).toEqual([undefined, undefined]);
  chart.api.undo();
  expect(locked()).toEqual([true, true]);
  chart.api.removeAll();
  expect(chart.api.now.drawings).toHaveLength(2);
  // One that is as it should be is no part of the step.
  chart.api.change(other, { inputs: { width: 5 } });
  chart.api.lockAll(true);
  chart.api.undo();
  expect(chart.api.now.drawings.find(({ drawing }) => drawing.key === other.key)!.drawing.inputs.width).toBe(2);
  // What is new is not locked, and the lock of all says nothing to an empty symbol.
  chart.api.copy(other);
  expect(locked()).toEqual([undefined, true, true]);
  chart.api.lockAll(false);
  chart.api.removeAll();
  chart.api.lockAll(true);
  chart.api.undo();
  expect(chart.api.now.drawings).toHaveLength(3);
});

test('what `add` and `copy` return is a drawing that all functions take, also after it has changed', async () => {
  const { api } = withLine().chart;
  const added = api.add({ tool: 'trend-line', points: LINE });
  expect(api.now.drawings[0]!.drawing).toEqual(added);
  api.change(added, { inputs: { width: 4 } });
  api.keepPrices(added);
  api.toBack(added);
  expect(api.now.drawings.at(-1)!.drawing).toMatchObject({ key: added.key, inputs: { width: 4 } });
  api.toFront(added);
  api.select(added);
  api.useAsDefault(added);
  const copy = api.copy(added);
  expect([copy.inputs.width, api.now.selected]).toEqual([4, copy.key]);
  api.remove(added);
  api.remove(added);
  expect(api.now.drawings).toHaveLength(2);
  for (const name of ['select', 'edit', 'goTo', 'keepPrices', 'copy', 'toFront', 'toBack', 'useAsDefault'] as const) {
    expect(() => api[name](added), name).toThrow(`there is no drawing "${added.key}"`);
  }
});

test('a copy stands beside it, is selected, and is neither locked nor hidden', () => {
  const { chart, key } = withLine();
  chart.api.change(key, { locked: true, inputs: { width: 4 } });
  const { key: copy } = chart.api.copy(key);
  // 12 px are one bar and 0.8.
  expect([chart.api.now.selected, placesOf(chart), placesOf(chart, 1)]).toEqual([
    copy,
    [
      [90, 46.5],
      [-1, 50],
    ],
    [
      [89, 47.3],
      [99, 50.8],
    ],
  ]);
  expect(stored(chart)).toMatchObject({ key: copy, inputs: { width: 4 } });
  expect(stored(chart).locked).toBeUndefined();
  expect(() => chart.api.copy('nope')).toThrow('there is no drawing "nope"');
});

test('delete all leaves the locked ones, and one undo brings the others back to their places', () => {
  const { chart, key } = withLine();
  const others = [41, 42, 43].map(
    (price) => chart.api.add({ tool: 'horizontal-line', points: [{ time: TIMES[90]!, price }] }).key,
  );
  chart.api.change(others[1]!, { locked: true });
  const keys = () => chart.api.now.drawings.map(({ drawing }) => drawing.key);
  const before = keys();
  chart.api.removeAll();
  expect(keys()).toEqual([others[1]]);
  chart.api.undo();
  expect(keys()).toEqual(before);
  chart.api.redo();
  expect(keys()).toEqual([others[1]]);
  expect(before).toContain(key);
  // With nothing left to delete there is no step.
  chart.api.removeAll();
  chart.api.undo();
  expect(keys()).toEqual(before);
});

test('"up to 1h" is away on a longer interval, but for the one that is selected, and it is still in the list', () => {
  const { chart, key } = withLine();
  chart.api.change(key, { upTo: '1h' });
  chart.paint();
  expect(chart.lines.length).toBeGreaterThan(0);
  chart.state.set({ ...chart.state.current, interval: '1D' });
  chart.paint();
  expect([chart.lines.length, chart.api.now.drawings.length]).toEqual([0, 1]);
  chart.api.select(key);
  expect(chart.api.now.selected).toBe(key);
  // A copy has the same limit.
  chart.api.copy(key);
  expect(stored(chart).upTo).toBe('1h');
  chart.api.change(key, { upTo: null });
  expect('upTo' in stored(chart, 1)).toBe(false);
  expect(() => chart.api.change(key, { upTo: 'soon' as never })).toThrow('Invalid interval: "soon"');
});

test('"from 1h" is away on a shorter interval, and the two limits must leave one', () => {
  const { chart, key } = withLine();
  const seenOn = (interval: '1h' | '5m' | '4h' | '1D') => {
    chart.state.set({ ...chart.state.current, interval });
    chart.paint();
    return chart.lines.length > 0;
  };
  chart.api.change(key, { from: '1h', upTo: '4h' });
  expect((['5m', '1h', '4h', '1D'] as const).map(seenOn)).toEqual([false, true, true, false]);
  expect(() => chart.api.change(key, { from: '1D' })).toThrow('"from" is longer than "upTo"');
  expect(() => chart.api.change(key, { upTo: '5m' })).toThrow('"from" is longer than "upTo"');
  expect(() => chart.api.change(key, { from: 'soon' as never })).toThrow('Invalid interval: "soon"');
  chart.api.change(key, { from: '1D', upTo: null });
  expect((['4h', '1D'] as const).map(seenOn)).toEqual([false, true]);
  chart.api.useAsDefault(key);
  expect(chart.saved).toMatchObject({ person: { drawings: { starts: { 'trend-line': { from: '1D' } } } } });
  const draw = () => {
    chart.pick('trend-line');
    chart.pull([200, 200], [300, 100]);
    return stored(chart).from;
  };
  expect(draw()).toBe('1D');
  // It would vanish at once.
  seenOn('1h');
  expect(draw()).toBeUndefined();
  chart.api.change(key, { from: null });
  expect(chart.api.now.drawings.find(({ drawing }) => drawing.key === key)!.drawing).not.toHaveProperty('from');
});

test('stored limits that leave no interval are none, and stay stored', () => {
  const { chart, key } = withLine();
  // As a version stores them that does not know `from`.
  const line = { ...stored(chart), from: '1D', upTo: '1h' };
  const saved = { person: { drawings: { all: [line] } } };
  chart.host.kept.replace(saved as never)();
  for (const interval of ['5m', '4h', '1W'] as const) {
    chart.state.set({ ...chart.state.current, interval });
    chart.paint();
    expect(chart.lines.length).toBeGreaterThan(0);
  }
  chart.api.change(key, { locked: true });
  expect(stored(chart)).toMatchObject({ from: '1D', upTo: '1h' });
});

test('as default: new ones begin with the look and the limit of a drawing, and without its words', () => {
  const { chart, key } = withLine();
  chart.api.change(key, { inputs: { color: '#0d9488', width: 4, text: 'Support' }, upTo: '1h' });
  chart.api.useAsDefault(key);
  expect(chart.saved).toMatchObject({
    person: { drawings: { starts: { 'trend-line': { inputs: { color: '#0d9488', width: 4 }, upTo: '1h' } } } },
  });
  const draw = () => {
    chart.pick('trend-line');
    chart.pull([200, 200], [300, 100]);
    return stored(chart);
  };
  // Already while it is drawn.
  chart.pick('trend-line');
  chart.press(200, 200);
  chart.drag([300, 100]);
  expect(chart.lines.some(({ width, color }) => width === 4 && color === '#0d9488')).toBe(true);
  chart.release(300, 100);
  expect(stored(chart)).toMatchObject({ inputs: { color: '#0d9488', width: 4, text: '' }, upTo: '1h' });
  // It would vanish at once.
  chart.state.set({ ...chart.state.current, interval: '1D' });
  chart.paint();
  expect(draw().upTo).toBeUndefined();
  // Code says itself what it wants.
  chart.api.add({ tool: 'trend-line', points: LINE });
  expect(stored(chart)).toMatchObject({ inputs: { width: 2 } });
});

test('stored defaults that do not fit any more, and a page that keeps them', () => {
  const saved = {
    person: {
      drawings: {
        starts: { 'trend-line': { inputs: { width: 99, color: '#0d9488' }, upTo: 'soon' }, 'horizontal-line': 5 },
      },
    },
  };
  const chart = new DrawingChart({ available: [trendLine, horizontalLine] });
  chart.host.kept.replace(saved)();
  chart.pick('trend-line');
  chart.pull([200, 200], [300, 100]);
  expect(stored(chart).inputs).toMatchObject({ width: 2, color: '#0d9488' });
  chart.pick('horizontal-line');
  chart.click(200, 250);
  expect(stored(chart).inputs).toMatchObject({ width: 2 });
});

test('one goes behind the others of its symbol and to their front, the undo takes it back', () => {
  const { chart, key: first } = withLine();
  const [second, third] = [0, 1].map(() => chart.api.add({ tool: 'trend-line', points: LINE }).key) as [string, string];
  const order = () => chart.api.now.drawings.map(({ drawing }) => drawing.key);
  expect(order()).toEqual([third, second, first]);
  chart.api.toFront(first);
  expect(order()).toEqual([first, third, second]);
  chart.api.toBack(third);
  expect(order()).toEqual([first, second, third]);
  chart.api.undo();
  expect(order()).toEqual([first, third, second]);
  chart.api.undo();
  expect(order()).toEqual([third, second, first]);
  chart.api.redo();
  expect(order()).toEqual([first, third, second]);
  // It is there already, so nothing is left to undo but the step before.
  chart.api.toFront(first);
  chart.api.undo();
  expect(order()).toEqual([third, second, first]);
  expect(() => chart.api.toBack('nope')).toThrow('there is no drawing "nope"');
});

test('the same ticker turns out to be another symbol under a held drawing: it stays as it was', () => {
  const { chart } = withLine();
  const { info } = chart.state.current;
  chart.click(495, 164);
  chart.press(495, 164);
  expect(chart.drag([500, 160])).toBe(false);
  chart.state.set({ ...chart.state.current, info: { ...info!, id: 'OTHER' } });
  chart.drag([520, 100]);
  chart.release(520, 100);
  chart.state.set({ ...chart.state.current, info });
  expect(placesOf(chart)).toEqual([
    [89, 47.3],
    [99, 50.8],
  ]);
});

test('nor does a mouse find one of them before the first picture of the other symbol', () => {
  const { chart } = withLine();
  const { info } = chart.state.current;
  chart.state.set({ ...chart.state.current, info: { ...info!, id: 'OTHER' } });
  chart.press(495, 164); // on the line of before, which still stands there
  expect(chart.errors).toEqual([]);
  expect(chart.api.now.selected).toBeNull();
});
