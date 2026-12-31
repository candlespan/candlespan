// The bars that a trader has picked, when they change or go.
import { expect, test, vi } from 'vitest';
import {
  volumeStudies,
  type Study,
  type VolumeStudiesApi,
  type VolumeStudiesOptions,
} from '../../../../src/indicators/volume-studies.ts';
import { DrawingChart } from '../../../helpers/drawings/drawn.ts';
import { TIMES } from '../../../helpers/drawings/frames.ts';
import { stubPage } from '../../../helpers/stub-page.ts';
import { at, StudiesChart } from '../../../helpers/studies-chart.ts';

const m = 60_000;
const hourBars = TIMES.map((time) => at(time, 50, 50, 1));
const fixed = { id: 'fixed', from: TIMES[80]!, to: TIMES[82]!, interval: '1h' } as const;
const chartOf = (options: VolumeStudiesOptions = {}) => {
  const c = new StudiesChart(volumeStudies({ controls: false, ...options }));
  c.fake.state.set({ ...c.fake.state.current, interval: '1m' });
  return c;
};
const gestures = (...initial: Study[]) => {
  const c = new DrawingChart({}, volumeStudies({ controls: false, initial }));
  c.paint({ bars: hourBars });
  return { c, api: c.host.apis.volumeStudies as VolumeStudiesApi };
};

test('Adding another study does not disable a previously picked bracket', () => {
  const { c, api } = gestures(fixed);
  api.add({ id: 'visible' });
  c.paint();
  c.click(365, 140);
  c.pull([375, 140], [395, 120], [405, 120]);
  expect(api.active[0]).toMatchObject({ to: TIMES[85] });
});

test('A deleted anchor or end on the original interval cannot be silently replaced', () => {
  const c = chartOf({
    initial: [
      { id: 'anchoredVwap', from: m, interval: '1m' },
      { id: 'fixed', from: 0, to: m, interval: '1m' },
    ],
  });
  const bars = [at(0, 10, 10, 1), at(m, 90, 90, 1), at(2 * m, 20, 20, 1)];
  c.frame(bars);
  c.frame([bars[0]!, bars[2]!]);
  expect(c.api.active.map((item) => c.api.valuesOf(item))).toEqual([null, null]);
});

test('Changing just the start of a 5m range on a 1m chart preserves the last five minutes', () => {
  const c = chartOf({ initial: [{ id: 'fixed', from: 0, to: 5 * m, interval: '5m' }] });
  const bars = Array.from({ length: 10 }, (_, i) => at(i * m, 1, 1, 1));
  c.frame(bars);
  expect(c.profiles()[0]!.bars).toBe(10);
  c.api.change(c.api.active[0]!, { from: m });
  c.frame(bars);
  expect(c.profiles()[0]!.bars).toBe(9);
});

test('The visible VWAP dot on the newest bar can be selected and deleted', () => {
  const { c, api } = gestures({ id: 'anchoredVwap', from: TIMES[99]! });
  expect(c.lines.at(-1)?.points).toEqual([545, 150, 545, 150]);
  c.click(545, 150);
  c.key('Delete');
  expect(api.active).toEqual([]);
});

test('First Enter picks the newest visible bar without needing an arrow', () => {
  const { c, api } = gestures();
  api.use('anchoredVwap');
  c.paint();
  c.key('Enter');
  expect(api.active[0]).toMatchObject({ from: TIMES[99] });
});

test('a picked bar that has gone is named, also on another interval, and the row offers to pick again', () => {
  stubPage();
  const chart = (interval: '5m' | '1m', bars: readonly number[]) => {
    const c = new StudiesChart(
      volumeStudies({
        initial: [
          { id: 'anchoredVwap', from: 5 * m, interval: '5m' },
          { id: 'fixed', from: 0, to: 5 * m, interval: '5m' },
        ],
      }),
    );
    c.fake.state.set({ ...c.fake.state.current, interval });
    return c.frame(
      bars.map((minute) => at(minute * m, 10, 10, 1)),
      { interval },
    );
  };
  const notes = (rows: ReturnType<typeof chart>) => rows.flatMap(({ row, note }) => (row ? [note] : []));
  const gone = 'no bar at Jan 1, 1970, 00:05';
  expect(notes(chart('5m', [0, 10]))).toEqual([gone, gone]);
  // Some minutes have no trade, and that takes nothing away.
  expect(notes(chart('1m', [0, 7, 12]))).toEqual([undefined, 'estimated']);
  const rows = chart('1m', [0, 12]);
  expect(notes(rows)).toEqual([gone, gone]);
  expect(rows[0]!.row!.actions![0]).toMatchObject({ icon: 'again', label: 'Pick Anchored VWAP again' });
  vi.unstubAllGlobals();
});

test('one end cannot be changed on another interval while nobody knows the other', () => {
  const c = chartOf({ initial: [{ id: 'fixed', from: 0, to: 5 * m, interval: '5m' }] });
  expect(() => c.api.change(c.api.active[0]!, { from: m })).toThrow('needs "from" and "to"');
  c.api.change(c.api.active[0]!, { from: m, to: 2 * m });
  expect(c.api.active[0]).toMatchObject({ from: m, to: 2 * m, interval: '1m' });
});

test('on another interval its inputs change, and it is hidden and shown again, without its ends', () => {
  const c = chartOf({ initial: [{ id: 'fixed', from: 0, to: 5 * m, interval: '5m' }] });
  // While it is hidden nobody knows which minutes it has.
  for (const changes of [{ hidden: true }, { inputs: { rows: 30 } }, { hidden: false }]) {
    c.api.change(c.api.active[0]!, changes);
    c.frame([at(0, 1, 1, 1)]);
  }
  expect(c.api.active[0]).toMatchObject({ from: 0, to: 5 * m, interval: '5m', inputs: { rows: 30 } });
  expect(c.api.active[0]).not.toHaveProperty('hidden');
});

test('undo brings back where a range was, by whomever it was moved, and nothing on another symbol', () => {
  const { c, api } = gestures(fixed);
  const { undo } = api;
  c.click(365, 140);
  c.pull([375, 140], [395, 120], [405, 120]);
  expect(api.active[0]).toMatchObject({ from: fixed.from, to: TIMES[85] });
  undo();
  expect(api.active[0]).toMatchObject({ from: fixed.from, to: fixed.to });
  api.change(api.active[0]!, { from: TIMES[70]! });
  undo();
  expect(api.active[0]).toMatchObject({ from: fixed.from, to: fixed.to });
  api.change(api.active[0]!, { from: TIMES[70]! });
  const before = c.state.current;
  c.state.set({ ...before, symbol: 'MSFT', info: { ...before.info!, id: 'MSFT' } });
  undo();
  c.state.set(before);
  expect(api.active[0]).toMatchObject({ from: TIMES[70] });
});

test('another color meanwhile does not break off a drag', () => {
  const { c, api } = gestures(fixed);
  c.click(365, 140);
  c.press(375, 140);
  c.drag([395, 120]);
  api.change(api.active[0]!, { inputs: { color: '#112233' } });
  c.drag([405, 120]);
  c.release(405, 120);
  expect(api.active[0]).toMatchObject({ to: TIMES[85], inputs: { color: '#112233' } });
});
