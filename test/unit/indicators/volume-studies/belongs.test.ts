// To which symbol and layout a study belongs.
import { expect, test } from 'vitest';
import {
  volumeStudies,
  type Study,
  type VolumeStudiesApi,
  type VolumeStudiesOptions,
} from '../../../../src/indicators/volume-studies.ts';
import { DrawingChart } from '../../../helpers/drawings/drawn.ts';
import { TIMES } from '../../../helpers/drawings/frames.ts';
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

test('A layout can reuse a key for another kind of study', () => {
  const c = chartOf();
  const bars = [at(0, 10, 10, 1), at(m, 20, 20, 1)];
  c.frame(bars);
  const key = c.api.active[0]!.key;
  c.fake.host.kept.replace({ layout: { volumeStudies: { active: [{ id: 'anchoredVwap', key, from: m }] } } })();
  c.frame(bars);
  expect(c.api.valuesOf(c.api.active[0]!)).toMatchObject({ id: 'anchoredVwap', value: 20 });
});

test('A page calling add before symbol resolution cannot create a pick on every symbol', () => {
  const c = chartOf({ initial: [] });
  c.fake.state.set({ ...c.fake.state.current, info: null, status: 'loading' });
  try {
    c.api.add({ id: 'anchoredVwap', from: m });
  } catch {
    expect(c.api.active).toEqual([]);
  }
  c.fake.state.set({
    ...c.fake.state.current,
    status: 'ready',
    symbol: 'MSFT',
    info: { id: 'MSFT', name: 'Microsoft', intervals: ['1m'], timezone: 'UTC', tickSize: 1 },
  });
  expect(c.api.active).toEqual([]);
});

test('Invalid intervals from storage cannot break the other studies at draw time', () => {
  const c = chartOf();
  c.fake.host.kept.replace({
    layout: { volumeStudies: { active: [{ id: 'visible' }, { ...fixed, interval: 'broken' }] } },
  })();
  expect(() => c.frame(hourBars, { interval: '1h' })).not.toThrow();
  expect(c.profiles()).toHaveLength(1);
});

test('A selected item in one layout cannot delete an unselected item in the next', () => {
  const { c, api } = gestures(fixed);
  c.click(365, 140);
  c.host.kept.replace({
    layout: { volumeStudies: { active: [{ ...fixed, from: TIMES[70], key: api.active[0]!.key }] } },
  })();
  c.paint();
  c.key('Delete');
  expect(api.active).toHaveLength(1);
});

test('On a new symbol undo cannot reinsert the previous symbol’s deleted study', () => {
  const c = chartOf({ initial: [] });
  c.api.remove(c.api.add({ id: 'anchoredVwap', from: m }));
  const old = c.fake.state.current.info!;
  c.fake.state.set({ ...c.fake.state.current, symbol: 'MSFT', info: { ...old, id: 'MSFT' } });
  c.api.undo();
  c.fake.state.set({ ...c.fake.state.current, symbol: 'AAPL', info: old });
  expect(c.api.active).toEqual([]);
});

test('A partially picked range stays out of the next layout', () => {
  const { c, api } = gestures();
  api.use('fixed');
  c.paint();
  c.click(365, 140);
  c.host.kept.replace({ layout: { volumeStudies: { active: [] } } })();
  c.paint();
  c.click(405, 140);
  expect(api.active).toEqual([]);
});

test('what a page adds before the symbol is known is there once it is', () => {
  const c = chartOf({ initial: [] });
  const { info } = c.fake.state.current;
  c.fake.state.set({ ...c.fake.state.current, info: null, status: 'loading' });
  c.api.add({ id: 'anchoredVwap', from: m });
  c.fake.state.set({ ...c.fake.state.current, info, status: 'ready' });
  c.frame([at(0, 10, 10, 1), at(m, 20, 20, 1)]);
  expect(c.api.valuesOf(c.api.active[0]!)).toMatchObject({ value: 20 });
});

test('a saved study whose bars nobody can know stays saved, and the page hears why once', () => {
  const { c, api } = gestures();
  const bad = [
    { ...fixed, from: 1e300 },
    { ...fixed, to: 0 },
    { ...fixed, symbolId: 7 },
    { ...fixed, from: '5' },
  ].map((each, i) => ({ ...each, key: `k${i}` }));
  c.host.kept.replace({ layout: { volumeStudies: { active: bad } } })();
  c.paint();
  api.add({ id: 'visible' });
  expect([api.active.length, c.errors.length]).toEqual([1, 4]);
  expect(c.saved.layout).toMatchObject({ volumeStudies: { active: [...bad, { id: 'visible' }] } });
});

test('a drag ends with the layout and with the symbol that it began in', () => {
  const { c, api } = gestures(fixed);
  const drag = () => {
    c.click(365, 140);
    c.press(375, 140);
    c.drag([395, 120]);
  };
  drag();
  c.host.kept.replace({ layout: { volumeStudies: { active: [{ ...fixed, key: api.active[0]!.key }] } } })();
  c.drag([405, 120]);
  c.release(405, 120);
  expect(api.active[0]).toMatchObject({ to: fixed.to });
  c.paint();
  drag();
  c.state.set({ ...c.state.current, symbol: 'MSFT', info: { ...c.state.current.info!, id: 'MSFT' } });
  c.drag([405, 120]);
  c.release(405, 120);
  expect(api.active[0]).toMatchObject({ to: fixed.to });
});
