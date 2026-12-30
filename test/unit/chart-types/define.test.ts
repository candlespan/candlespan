import { expect, test } from 'vitest';
import { defineChartType, type ChartTypeDefinition, type TypeSettings } from '../../../src/chart-types/define.ts';
import type { Layer } from '../../../src/module-types.ts';

const settings: TypeSettings = { color: '#123456', lineWidth: 2, level: null };
const layer = (): Layer => ({ draw() {} });
const dots = { id: 'acme/dots', name: 'Dots', layer };

test('keeps the id as its type, and freezes the result', () => {
  const given = { ...dots, icon: 'M3 3h2', derived: true, color: 'red' };
  const type = defineChartType(given);
  const id: string = type.id;
  expect({ ...type, layer: undefined }).toEqual({
    id,
    name: 'Dots',
    icon: 'M3 3h2',
    derived: true,
    level: false,
    layer: undefined,
  });
  expect(Object.isFrozen(type)).toBe(true);
  given.name = 'Other';
  expect(type.name).toBe('Dots');

  const own = defineChartType({ id: 'acme/own', name: 'Own', layer });
  const exact: 'acme/own' = own.id;
  // @ts-expect-error another id
  const other: 'acme/dots' = own.id;
  expect([exact, other]).toEqual(['acme/own', 'acme/own']);
});

test('binds layer: a type that is an instance of a class works', () => {
  class Dots implements ChartTypeDefinition {
    readonly id = 'acme/dots';
    readonly name = 'Dots';
    readonly #seen: TypeSettings[] = [];
    layer(given: TypeSettings) {
      this.#seen.push(given);
      return { draw() {}, history: this.#seen.length };
    }
  }
  const { layer } = defineChartType(new Dots());
  expect([layer!(settings).history, layer!(settings).history]).toEqual([1, 2]);
});

test('refuses each flaw with its message', () => {
  for (const nothing of [undefined, null, 'line', layer]) {
    expect(() => defineChartType(nothing as never)).toThrow(new TypeError('defineChartType needs a type'));
  }
  const [name, noLayer] = ['needs an id and a name', 'needs a layer, which is a function or null'];
  const icon = 'needs an icon as the path data of an SVG';
  const flaws: [object, string][] = [
    [{ id: undefined }, `Chart type "undefined": ${name}`],
    [{ id: '' }, `Chart type "": ${name}`],
    [{ id: 5 }, `Chart type "5": ${name}`],
    [{ name: undefined }, `Chart type "acme/dots": ${name}`],
    [{ name: '' }, `Chart type "acme/dots": ${name}`],
    [{ name: 5 }, `Chart type "acme/dots": ${name}`],
    [{ layer: undefined }, `Chart type "acme/dots": ${noLayer}`],
    [{ layer: layer() }, `Chart type "acme/dots": ${noLayer}`],
    [{ id: 'candles' }, 'Chart type "candles": is the id of the candles of the chart'],
    [{ icon: '' }, `Chart type "acme/dots": ${icon}`],
    [{ icon: null }, `Chart type "acme/dots": ${icon}`],
    [{ icon: 5 }, `Chart type "acme/dots": ${icon}`],
    // The first one of them counts.
    [{ name: '', layer: 5, icon: 5 }, `Chart type "acme/dots": ${name}`],
    [{ id: 'candles', layer: 5, icon: 5 }, `Chart type "candles": ${noLayer}`],
    [{ id: 'candles', icon: 5 }, 'Chart type "candles": is the id of the candles of the chart'],
  ];
  for (const [change, message] of flaws) {
    expect(() => defineChartType({ ...dots, ...change } as ChartTypeDefinition)).toThrow(new RangeError(message));
  }
  expect(defineChartType({ id: 'candles', name: 'Candles', layer: null }).layer).toBe(null);
  expect(defineChartType({ ...dots, layer: null }).layer).toBe(null);
});

test('level stays with the frozen type, and is false without it', () => {
  const level = (value: unknown) => defineChartType({ ...dots, level: value as boolean }).level;
  expect([undefined, true, false, 1].map(level)).toEqual([false, true, false, true]);
});

test('derived is a boolean', () => {
  const derived = (value: unknown) => defineChartType({ ...dots, derived: value as boolean }).derived;
  expect([undefined, true, false, 1].map(derived)).toEqual([false, true, false, true]);
  expect(defineChartType(dots)).toMatchObject({ derived: false, icon: undefined });
});
