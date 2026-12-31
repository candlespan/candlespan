import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { indicators, sma } from '../../../../src/indicators.ts';
import {
  volumeStudies,
  type ActiveStudy,
  type VolumeStudiesOptions,
} from '../../../../src/indicators/volume-studies.ts';
import { lazy } from '../../../helpers/fake-module.ts';
import { stubPage } from '../../../helpers/stub-page.ts';
import { at, StudiesChart } from '../../../helpers/studies-chart.ts';

const PAN = [at(1, 10, 12, 9), at(2, 11, 11, 4)];
/** Without the menu, because it needs a DOM. */
const plain = (options: VolumeStudiesOptions = {}) => new StudiesChart(volumeStudies({ controls: false, ...options }));
const boxesOf = (chart: StudiesChart, ...given: Parameters<StudiesChart['frame']>) => chart.frame(...given)[0]!.boxes;
const volumes = (chart: StudiesChart) => chart.profiles()[0]?.rows.map(({ volume }) => volume);

describe('the volume profile', () => {
  test('has the bars in view, and with others another picture', () => {
    const chart = plain();
    const boxes = boxesOf(chart, PAN);
    expect(volumes(chart)).toEqual([3, 7, 3]);
    // Rows from the right on, a quarter of 100 pixels for the longest, each around its price.
    expect(boxes.slice(0, 3).map(({ x, low, width }) => [x, low, Math.round(width * 7)])).toEqual([
      [100 - 75 / 7, 9.5, 75],
      [75, 10.5, 175],
      [100 - 75 / 7, 11.5, 75],
    ]);
    boxesOf(chart, PAN, { from: 1 });
    expect(volumes(chart)).toEqual([4]);
    expect(chart.api.valuesOf(chart.api.active[0]!)).toMatchObject({
      id: 'visible',
      symbolId: 'AAPL',
      interval: '1m',
      profiles: [{ from: 2, to: 2, bars: 1, open: true }],
    });
  });

  test('its row has the point and the area, and says once that they are estimates', () => {
    const chart = plain({ initial: [{ id: 'visible', hidden: true }, { id: 'visible' }, { id: 'visible' }] });
    const rows = chart.frame(PAN);
    expect(rows.map(({ texts }) => texts)).toEqual([[], ['POC $11', 'VA $10 to $11'], ['POC $11', 'VA $10 to $11']]);
    expect(rows.map(({ note }) => note)).toEqual(['hidden', 'estimated', undefined]);
  });

  test('without the volume of each bar it has no levels, and says it even without the crosshair', () => {
    const [shown] = plain().frame([...PAN, at(3, 10, 12)]);
    expect([shown!.texts, shown!.note, shown!.row!.always]).toEqual([[], 'volume of 2 of 3 bars', true]);
    expect(shown!.boxes).toHaveLength(3);
    const [none] = plain().frame([at(1, 10, 12, 0)]);
    expect([none!.boxes, none!.note]).toEqual([[], 'no volume']);
    expect(plain().frame([at(1, 10, 12)])[0]).toMatchObject({ boxes: [], note: 'no volume' });
  });

  test('a row below zero of a logarithm ends at the edge of the pane', () => {
    const y = (price: number) => (price > 0 ? 50 - 10 * Math.log(price) : NaN);
    const boxes = boxesOf(plain({ defaults: { lines: false } }), [at(1, 1, 3, 3)], { y, tickSize: 2 });
    expect(boxes.length).toBeGreaterThan(0);
    expect(boxes.every(({ low, high }) => Number.isFinite(low) && high > low)).toBe(true);
  });

  test('of many rows on one pixel the longest is there', () => {
    const y = (price: number) => 50 - price / 100;
    const boxes = boxesOf(plain({ defaults: { lines: false } }), [at(1, 0, 40, 41), at(2, 20, 20, 20)], { y });
    expect(boxes).toHaveLength(1);
    expect(boxes[0]!.width).toBe(25);
  });

  test('takes its inputs, its place and its colors', () => {
    const chart = plain({ defaults: { side: 'left', width: 50, color: '#123456', lines: false, rows: 2 } });
    const boxes = boxesOf(chart, PAN);
    expect(boxes.map(({ x, width, color }) => [x, Math.round(width), color])).toEqual([
      [0, 50, '#123456'],
      [0, 15, '#123456'],
    ]);
    const [study] = chart.api.active;
    chart.api.change(study!, { inputs: { rows: 48 } });
    expect(boxesOf(chart, PAN)).toHaveLength(3);
    expect(chart.api.active[0]).toMatchObject({ key: study!.key, inputs: { rows: 48, width: 50 } });
  });

  test('shows nothing of the symbol before, and nothing while it is hidden', () => {
    const chart = plain();
    chart.frame(PAN);
    const [study] = chart.api.active;
    chart.fake.update({ symbol: 'MSFT' });
    expect(chart.api.valuesOf(study!)).toBeNull();
    chart.frame(PAN);
    chart.api.change(study!, { hidden: true });
    expect([chart.api.valuesOf(study!), boxesOf(chart, PAN)]).toEqual([null, []]);
  });
});

describe('the api', () => {
  test('adds, tells, removes and takes that back', () => {
    const chart = plain({ initial: [] });
    const heard = vi.fn<() => void>();
    const end = chart.api.watch(heard);
    const added = chart.api.add({ id: 'visible', inputs: { side: 'left' } });
    expect([heard.mock.calls.length, chart.api.active]).toEqual([2, [added]]);
    chart.api.remove(added);
    expect(chart.api.active).toEqual([]);
    chart.api.remove(added);
    chart.api.undo();
    expect(chart.api.active).toEqual([added]);
    end();
    chart.api.remove(added);
    expect(heard).toHaveBeenCalledTimes(4);
    expect(() => chart.api.change(added, { hidden: true })).toThrow('not on the chart any more');
  });

  test('the values go to who watches them, once for each picture that has others', async () => {
    const chart = plain();
    const heard = vi.fn<(values: unknown) => void>();
    chart.api.watchValues(chart.api.active[0]!, heard);
    chart.frame(PAN);
    chart.frame(PAN);
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(heard.mock.calls.map(([values]) => values)).toEqual([null, chart.api.valuesOf(chart.api.active[0]!)]);
  });

  test('a wrong call changes nothing and says why', () => {
    const { api } = plain();
    const before = api.active;
    for (const [wrong, why] of [
      [() => api.add({ id: 'nope' as 'visible' }), 'nope'],
      [() => api.add({ id: 'visible', inputs: { rows: 0 } }), 'rows'],
      [() => api.add({ id: 'visible', hidden: 1 as never }), '"hidden" must be a boolean'],
      [() => api.change(before[0]!, { inputs: { side: 'up' as 'left' } }), 'side'],
      [() => api.update({ available: ['nope' as 'visible'] }), 'there is no "nope"'],
      [() => api.update({ nope: 1 } as never), 'nope'],
    ] as const) {
      expect(wrong).toThrow(why);
    }
    expect(api.active).toEqual(before);
    expect(() => volumeStudies({ defaults: { width: 90 } })).toThrow('"width" of "defaults"');
  });

  test('what is stored fits into "initial", and one of a later version stays where it is', () => {
    const first = plain();
    first.api.change(first.api.active[0]!, { inputs: { rows: 20 } });
    const saved = JSON.parse(JSON.stringify(first.api.active)) as ActiveStudy[];
    const chart = plain({ initial: [{ id: 'later' } as never, ...saved] });
    expect(chart.api.active).toMatchObject([{ id: 'visible', inputs: { rows: 20 } }]);
  });
});

describe('the menu', () => {
  beforeEach(() => void stubPage());
  afterEach(() => void vi.unstubAllGlobals());

  const names = ({ fake }: StudiesChart) => fake.host.elements.end.map((element) => textOf(element));
  const textOf = (element: unknown) => (element as { textContent: string }).textContent;
  const withMenu = () => indicators({ available: [sma] });

  test('alone it has a button of its own', () => {
    const chart = new StudiesChart(volumeStudies());
    expect(names(chart)).toHaveLength(1);
    expect(names(chart)[0]).toContain('Volume profile');
  });

  test.each([
    ['before', () => [volumeStudies(), withMenu()]],
    ['behind', () => [withMenu(), volumeStudies()]],
  ])('%s the indicators it is in their menu, and has no button', (_, modules) => {
    const chart = new StudiesChart(...modules());
    expect(names(chart)).toHaveLength(1);
    expect(names(chart)[0]).toContain('Indicators');
  });

  test('loaded later, taken out again, and with another symbol in between', async () => {
    const late = lazy();
    const own = withMenu();
    const chart = new StudiesChart(own, late.entry);
    chart.fake.update({ symbol: 'MSFT' });
    await late.arrive(volumeStudies());
    expect(names(chart)).toHaveLength(1);
    chart.fake.host.set([late.entry]);
    expect(names(chart)).toHaveLength(1);
    expect(names(chart)[0]).toContain('Volume profile');
  });

  test('indicators without a menu leave it its button', () => {
    const chart = new StudiesChart(indicators({ available: [sma], controls: false }), volumeStudies());
    expect(names(chart)[0]).toContain('Volume profile');
    chart.indicators.update({ controls: true });
    expect(names(chart)).toHaveLength(1);
    expect(names(chart)[0]).toContain('Indicators');
  });

  test('without controls there is none, and the api still works', () => {
    const chart = new StudiesChart(volumeStudies({ controls: false }));
    expect(names(chart)).toEqual([]);
    expect(chart.frame(PAN)[0]!.row!.actions).toBeUndefined();
    chart.api.update({ controls: true });
    expect(names(chart)).toHaveLength(1);
    expect(chart.frame(PAN)[0]!.row!.actions?.map(({ icon }) => icon)).toEqual(['settings', 'hide', 'remove']);
  });
});
