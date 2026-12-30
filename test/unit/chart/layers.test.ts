import { describe, expect, it, test } from 'vitest';
import { coloredTheme, layered, pageOptions } from '../../../src/chart/layers.ts';
import { settingsOf } from '../../../src/chart/settings.ts';
import type { ChartOptions } from '../../../src/types.ts';
import { themeOf } from '../../helpers/fake-module.ts';

const settings = (options: Partial<ChartOptions> = {}) => settingsOf(options as ChartOptions);
const page = settings();
const theme = themeOf('#000000');

test('nothing over it: the same objects', () => {
  expect(layered(page, null)).toBe(page);
  expect(layered(page, {})).toBe(page);
  expect(layered(page, { up: '#00c8ff', prices: undefined })).toBe(page);
  expect(coloredTheme(theme, null, 'red')).toBe(theme);
  expect(coloredTheme(theme, { grid: false }, 'red')).toBe(theme);
  expect(coloredTheme(theme, { up: theme.up, down: theme.down }, 'red')).toBe(theme);
});

describe('the grid', () => {
  const vertical = { vertical: true, horizontal: false };
  const horizontal = { vertical: false, horizontal: true };
  const both = { vertical: true, horizontal: true };
  const none = { vertical: false, horizontal: false };
  it.each([
    [vertical, true, vertical],
    [horizontal, true, horizontal],
    [none, true, both],
    [false, true, both],
    [both, false, false],
    [vertical, undefined, vertical],
  ] as const)('%j with %s over it', (grid, on, expected) => {
    expect(layered(settings({ grid }), { grid: on }).grid).toEqual(expected);
  });
});

describe('the legend, each switch by itself', () => {
  const usual = { symbol: true, time: true, prices: true, modules: true, background: 0 };
  const only = { symbol: false, time: false, prices: false, modules: false, background: 0 };
  it.each([
    [false, { prices: true }, { ...only, prices: true }],
    [false, { modules: true, prices: false }, { ...only, modules: true }],
    [false, { prices: false }, false],
    [undefined, { prices: false, modules: false }, { ...usual, prices: false, modules: false }],
    [{ background: 0.3 }, { modules: false }, { ...usual, modules: false, background: 0.3 }],
    [{ prices: false }, { modules: true }, { ...usual, prices: false }],
  ] as const)('%j with %j over it', (legend, over, expected) => {
    expect(layered(settings({ legend }), over).legend).toEqual(expected);
  });
});

it.each([
  [undefined, 'UTC', 'UTC'],
  ['Europe/Warsaw', 'exchange', undefined],
  ['Europe/Warsaw', undefined, 'Europe/Warsaw'],
])('the time zone %s with %s over it', (timezone, over, expected) => {
  expect(layered(settings({ timezone }), { timezone: over }).timezone).toBe(expected);
});

test('all other options are the same objects', () => {
  const datafeed = {} as ChartOptions['datafeed'];
  const own = settings({ datafeed });
  const result = layered(own, { grid: false, prices: false, timezone: 'UTC' });
  expect(result.view).toBe(own.view);
  expect(result.datafeed).toBe(datafeed);
});

test('two colors, one color, and what an error looks like', () => {
  expect(coloredTheme(theme, { up: '#00c8ff' }, 'red')).toEqual({
    ...theme,
    up: '#00c8ff',
    controls: { destructive: 'red' },
  });
  expect(coloredTheme(theme, { down: '#ffb000' }, 'red')).toMatchObject({ up: theme.up, down: '#ffb000' });
  const own = { ...theme, controls: { radius: 2, destructive: '#aa0000' } };
  expect(coloredTheme(own, { up: '#00c8ff', down: '#ffb000' }, 'red').controls).toEqual(own.controls);
});

test('what the page has', () => {
  const { up, down } = theme;
  expect(pageOptions(page, theme)).toStrictEqual({ grid: true, prices: true, modules: true, up, down, theme });
  expect(pageOptions(settings({ legend: false, grid: false, timezone: 'UTC' }), theme)).toStrictEqual({
    grid: false,
    prices: false,
    modules: false,
    timezone: 'UTC',
    up,
    down,
    theme,
  });
  expect(pageOptions(settings({ grid: { vertical: true, horizontal: false } }), theme).grid).toBe(true);
  expect(pageOptions(settings({ grid: { vertical: false, horizontal: false } }), theme).grid).toBe(false);
  expect(pageOptions(settings({ legend: { modules: false } }), theme)).toMatchObject({ prices: true, modules: false });
});
