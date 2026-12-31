import { expect, test, vi } from 'vitest';
import { dark as standard } from '../../src/default-theme.ts';
import { dark, greenRed, light, theme } from '../../src/theme.ts';
import type { Theme } from '../../src/types.ts';
import { contrast } from '../../src/controls/contrast.ts';
import { FakeChart } from '../helpers/fake-module.ts';
import { readColor } from '../helpers/read-color.ts';

test('theme makes a module that sets it, for several charts at once', () => {
  const [a, b] = [new FakeChart(), new FakeChart()];
  const mine = { ...dark, up: '#dc8518' };
  const look = theme(mine);
  a.host.set([look]);
  b.host.set([theme(light), look]);
  expect([a.host.theme, b.host.theme]).toEqual([mine, mine]);
  a.host.set([]);
  expect([a.host.theme, b.host.theme]).toEqual([undefined, mine]);
});

test('a theme that cannot be painted is an error of the module "theme"', () => {
  const chart = new FakeChart();
  chart.host.set([theme({ ...dark, background: 'nope' })]);
  expect(chart.host.failed).toEqual(['theme']);
  expect(chart.errors.map(({ code }) => code)).toEqual(['module-failed']);
});

test('no theme, as from a list with `theme` in place of `theme(light)`, says what is missing', async () => {
  expect(() => theme(undefined as unknown as Theme)).toThrow(
    new TypeError('theme: has to be an object, as in theme(light)'),
  );
  const chart = new FakeChart();
  chart.host.set([theme as never]);
  await vi.waitFor(() =>
    expect(chart.errors[0]?.message).toBe(
      'A module could not be loaded: theme: has to be an object, as in theme(light)',
    ),
  );
});

test('dark is the look of the core, and light has the same fields', () => {
  expect(dark).toBe(standard);
  expect(Object.keys(light)).toEqual(Object.keys(dark));
  for (const { fontFamily, controls, ...colors } of [dark, light]) {
    expect(fontFamily).toContain('sans-serif');
    for (const color of Object.values(colors)) {
      expect(color).toMatch(/^#[0-9a-f]{6}$/);
    }
    expect(Object.isFrozen(controls)).toBe(true);
  }
});

test('up and down can be read on the background, in both pairs', () => {
  for (const [name, base] of Object.entries({ dark, light }) as ['dark' | 'light', Theme][]) {
    for (const { up, down, background } of [base, { ...base, ...greenRed[name] }]) {
      for (const color of [up, down]) {
        expect(contrast(readColor(color), readColor(background))).toBeGreaterThan(4.5);
      }
    }
  }
});

test('nobody can change dark or light for the other charts of the page', () => {
  for (const each of [dark, light] as Theme[]) {
    expect(() => (each.up = '#ffffff')).toThrow(TypeError);
  }
});
