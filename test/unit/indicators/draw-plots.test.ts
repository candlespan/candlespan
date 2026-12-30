import { describe, expect, test } from 'vitest';
import { defineIndicator, type Indicator, type Plot, type PlotValues } from '../../../src/indicators.ts';
import { barsOf, IndicatorChart, indicators } from '../../helpers/indicator-chart.ts';

const { NaN: none } = Number;
const color = (value: string) => ({ type: 'color', label: 'Color', default: value }) as const;

/** One plot with these values, in a pane where a value is its own height and a bar its own place. 16 px are to be seen. */
function shown(plot: Plot, value: PlotValues, { from, to, at }: { from?: number; to?: number; at?: number } = {}) {
  const count = 'colors' in value ? value.values.length : value.length;
  const study = defineIndicator({
    id: 'mine',
    name: 'Mine',
    inputs: {
      up: color('#00ff00'),
      down: color('#ff0000'),
      shift: { type: 'integer', label: 'Shift', default: 2, min: 1, max: 9 },
      size: { type: 'number', label: 'Size', default: 6 },
    },
    warmup: () => 3,
    pane: 'main',
    plots: { value: plot as Plot<'up'> },
    calculate: () => ({ value }),
  });
  const chart = new IndicatorChart(indicators({ available: [study as Indicator], initial: [{ id: 'mine' }] }));
  const layer = chart.frame({
    bars: barsOf(Array(count).fill(1)),
    ...(from !== undefined && { from }),
    ...(to !== undefined && { to }),
    ...(at !== undefined && { at }),
  })[0]!.layers[0]!;
  return { ...layer, errors: chart.errors };
}

describe('points', () => {
  test('a dot for each value, 4 px across or as large as its input', () => {
    const plain = shown({ type: 'points', color: 'up' }, [5, none, 7]);
    // One call: a line from a point to itself is a dot, and NaN parts them.
    expect(plain.lines).toEqual([{ values: [5, none, 7], width: 4, color: '#00ff00' }]);
    expect(plain.dots).toEqual([]);
    const large = shown({ type: 'points', color: 'up', width: 'size' }, [5, 6, 7]);
    expect([large.lines[0]!.width, large.label]).toEqual([6, 'Mine 2']);
  });
});

describe('ahead and back', () => {
  test('a line ahead goes on right of the last bar, one back ends before it', () => {
    const ahead = shown({ type: 'line', color: 'up', ahead: 2 }, [5, 6, 7]);
    expect(Object.values(ahead.lines[0]!.values)).toEqual([none, none, 5, 6, 7]);
    expect(Object.values(shown({ type: 'line', color: 'up', back: 2 }, [5, 6, 7, 8]).lines[0]!.values)).toEqual([
      7,
      8,
      none,
      none,
    ]);
    expect(Object.values(shown({ type: 'line', color: 'up', back: 'shift' }, [5, 6, 7, 8]).lines[0]!.values)).toEqual([
      7,
      8,
      none,
      none,
    ]);
  });

  test('the row and the axis have what is drawn at a bar', () => {
    const values = [5, 6, 70, 8];
    expect(shown({ type: 'line', color: 'up', ahead: 2 }, values, { at: 3 }).texts).toEqual(['$6']);
    expect(shown({ type: 'line', color: 'up', back: 2 }, values, { at: 0 }).texts).toEqual(['$70']);
    expect(shown({ type: 'line', color: 'up', back: 2 }, values, { at: 3 }).texts).toEqual(['–']);
    expect(shown({ type: 'line', color: 'up', ahead: 2 }, values, { from: 2, to: 2 }).range).toEqual({
      min: 5,
      max: 5,
    });
    // With the last bar, all that can lie right of it.
    expect(shown({ type: 'line', color: 'up', ahead: 2 }, values, { from: 3, to: 3 }).range).toEqual({
      min: 6,
      max: 70,
    });
    expect(shown({ type: 'line', color: 'up', back: 2 }, values, { from: 0, to: 0 }).range).toEqual({
      min: 70,
      max: 70,
    });
  });

  test('the first visible bar needs the bars from which its values come', () => {
    expect(shown({ type: 'line', color: 'up', ahead: 'shift' }, [1, 2]).history).toBe(5);
    expect(shown({ type: 'line', color: 'up', back: 'shift' }, [1, 2]).history).toBe(3);
  });
});

describe('a color per bar', () => {
  test('the piece of a line that ends at a bar has its color', () => {
    const { lines, row } = shown(
      { type: 'line', color: 'up' },
      { values: [1, 2, 3, 4], colors: [null, null, 'down', null] },
    );
    expect(lines).toEqual([
      { values: [1, 2, none, none], width: 1.5, color: '#00ff00' },
      { values: [none, 2, 3, none], width: 1.5, color: '#ff0000' },
      { values: [none, none, 3, 4], width: 1.5, color: '#00ff00' },
    ]);
    expect(row!.values[0]!.color).toBe('#00ff00');
  });

  test('columns: of the bar, else of the plot, else of the theme', () => {
    const colors = (plot: Plot, value: PlotValues) => shown(plot, value).rects.map(({ color }) => color);
    const values = [1, -1];
    const theme = colors({ type: 'columns' }, values);
    expect(new Set(theme).size).toBe(2);
    expect(colors({ type: 'columns', color: 'up' }, values)).toEqual(['#00ff00', '#00ff00']);
    expect(colors({ type: 'columns' }, { values, colors: ['down', null] })).toEqual(['#ff0000', theme[1]]);
  });

  test('it is drawn where its value is', () => {
    const { lines } = shown({ type: 'points', color: 'up', ahead: 1 }, { values: [1, 2], colors: ['down', null] });
    expect(lines.map(({ values, color }) => [Object.values(values), color])).toEqual([
      [[none, 1], '#ff0000'],
      [[none, none, 2], '#00ff00'],
    ]);
  });

  test.each([
    [{ values: [1, 2], colors: ['down'] }, 'has 1 colors for 2 values'],
    [{ values: [1, 2], colors: ['down', 'size'] }, 'has the color "size" for bar 1, and no color input has this name'],
    [{ values: [1, 2], colors: 'down' as unknown as string[] }, 'has colors that are no list'],
  ])('a mistake is said and nothing is drawn: %j', (value, message) => {
    const { errors, lines } = shown({ type: 'line', color: 'up' }, value);
    expect(errors.join()).toContain(message);
    expect(lines).toEqual([]);
  });
});
