// What all our modules store for a trader. It stays in browsers for years, so a name or a home here never changes.
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { candles, chartType, line } from '../../src/chart-types.ts';
import { indicators, rsi, sma } from '../../src/indicators.ts';
import { chartSettings } from '../../src/menus/chart-settings.ts';
import { intervalMenu } from '../../src/menus/interval-menu.ts';
import type { AnyModule } from '../../src/module-types.ts';
import { priceScale } from '../../src/scales.ts';
import { savedIn } from '../../src/storage/saved.ts';
import { volume } from '../../src/volume.ts';
import { savingChart } from '../helpers/saving-chart.ts';
import { memoryStorage } from '../helpers/storage/memory-storage.ts';

type Stored = Record<string, { version: number; settings: Record<string, Record<string, unknown>> }>;

/**
 * Texts of the first version, together with a value for every setting. Never change one: a new setting gets a file of its
 * own. 1: all at first. 2: the favorites.
 */
const FIRST = [1, 2].map(
  (file) => JSON.parse(readFileSync(new URL(`../fixtures/saved-${file}.json`, import.meta.url), 'utf8')) as Stored,
);

const modules: readonly AnyModule[] = [
  volume(),
  indicators({ available: [sma, rsi] }),
  chartType({ available: [candles, line] }),
  priceScale(),
  chartSettings(),
  intervalMenu(),
];

test('every setting and its home, by name', () => {
  const homes = modules.flatMap(({ name, settings }) =>
    Object.entries(settings!).map(([key, entry]) => `${name}.${key}: ${(entry as { home?: string }).home ?? 'layout'}`),
  );
  // A new setting adds its line. None goes, and none moves.
  expect(homes).toEqual([
    'volume.pane: layout',
    'volume.color: layout',
    'volume.height: layout',
    'volume.opacity: layout',
    'volume.legend: layout',
    'indicators.active: layout',
    'chartType.now: layout',
    'priceScale.now: layout',
    'chartSettings.upOnDark: person',
    'chartSettings.downOnDark: person',
    'chartSettings.upOnLight: person',
    'chartSettings.downOnLight: person',
    'chartSettings.grid: person',
    'chartSettings.legend: person',
    'chartSettings.timezone: person',
    'intervalMenu.favorites: person',
  ]);
});

test('a text of the first version is read', () => {
  const local = memoryStorage();
  const settingsIn = (name: string) =>
    Object.assign({}, ...FIRST.map((file) => file[name]?.settings)) as Stored[string]['settings'];
  const [layout, person] = ['candlespan/ann/chart/main', 'candlespan/ann/person'].map((name) => {
    local.setItem(name, JSON.stringify({ version: 1, settings: settingsIn(name) }));
    return settingsIn(name);
  });
  const { saved } = savedIn('ann', 'main', { local: () => local, session: memoryStorage });
  const chart = savingChart({ saved, modules });
  const now = Object.fromEntries(modules.map(({ name }) => [name, chart.settings(name).store.current.now]));
  expect(now).toEqual({ ...layout, ...person });
  expect(chart.errors).toEqual([]);
  expect(chart.saved).toEqual({ layout, person });
});
