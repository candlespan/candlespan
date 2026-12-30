import { expect, it, test } from 'vitest';
import type { ModuleSettings } from '../../../src/module-types.ts';
import { defaultsOf, overOf, readZone, START, type ChartLook } from '../../../src/menus/look.ts';
import { dark, light } from '../../../src/theme.ts';
import { readColor } from '../../helpers/read-color.ts';

const NOW: ChartLook = { ...START, grid: true, legend: true, timezone: 'exchange' };

/** With only these set by the trader. */
function over(set: Partial<ChartLook>, scheme: 'dark' | 'light' = 'dark', local?: string) {
  const from = Object.fromEntries(Object.keys(NOW).map((key) => [key, key in set ? 'person' : 'page']));
  return overOf({ ...NOW, ...set }, from as ModuleSettings<ChartLook>['from'], scheme, local);
}

test('the start colors are those of our two themes', () => {
  expect(START).toEqual({ upOnDark: dark.up, downOnDark: dark.down, upOnLight: light.up, downOnLight: light.down });
});

test('a dark theme fills the pair for dark ones, a light one the other', () => {
  const page = { grid: false, prices: true, modules: true };
  expect(defaultsOf({ ...page, theme: dark }, 'dark', readColor)).toStrictEqual({
    upOnDark: dark.up,
    downOnDark: dark.down,
    grid: false,
    legend: true,
    timezone: 'exchange',
  });
  expect(defaultsOf({ ...page, theme: light }, 'light', readColor)).toMatchObject({
    upOnLight: light.up,
    downOnLight: light.down,
  });
});

test('a color is as it is painted', () => {
  const theme = { ...dark, background: '#000000', up: 'rgba(255, 0, 0, 0.5)', down: '#0a0b0c' };
  expect(defaultsOf({ theme }, 'dark', readColor)).toMatchObject({ upOnDark: '#800000', downOnDark: '#0a0b0c' });
});

it.each([
  [true, true, true],
  [true, false, true],
  [false, true, true],
  [false, false, false],
])('prices %s and modules %s: legend %s', (prices, modules, legend) => {
  expect(defaultsOf({ theme: dark, prices, modules }, 'dark', readColor).legend).toBe(legend);
});

test('the time zone of the page', () => {
  expect(defaultsOf({ theme: dark, timezone: 'UTC' }, 'dark', readColor).timezone).toBe('UTC');
});

test('nothing set: null', () => {
  expect(over({})).toBe(null);
});

test('only the pair of the theme that is on', () => {
  expect(over({ upOnDark: '#00c8ff' }, 'dark')).toEqual({ up: '#00c8ff' });
  expect(over({ upOnDark: '#00c8ff' }, 'light')).toBe(null);
  expect(over({ downOnLight: '#aa0000' }, 'light')).toEqual({ down: '#aa0000' });
});

it.each([
  [{ grid: false }, undefined, { grid: false }],
  [{ legend: true }, undefined, { prices: true, modules: true }],
  [{ legend: false }, undefined, { prices: false, modules: false }],
  [{ timezone: 'exchange' }, 'Asia/Tokyo', { timezone: 'exchange' }],
  [{ timezone: 'local' }, 'Asia/Tokyo', { timezone: 'Asia/Tokyo' }],
  [{ timezone: 'local' }, undefined, null],
])('%j alone, on a computer in %s', (set, local, expected) => {
  expect(over(set, 'dark', local)).toEqual(expected);
});

it.each(['exchange', 'local', 'UTC', 'America/New_York'])('the zone %s', (zone) => {
  expect(readZone(zone)).toBe(zone);
});

it.each(['Mars/Base', '', 5, null, undefined])('no zone: %j', (value) => {
  expect(() => readZone(value)).toThrow(typeof value === 'string' ? RangeError : 'needs the name of a time zone');
});
