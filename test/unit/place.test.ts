import { expect, test } from 'vitest';
import { candles, chartType } from '../../src/chart-types.ts';
import { indicators, sma } from '../../src/indicators.ts';
import { layouts } from '../../src/layouts.ts';
import { intervalMenu } from '../../src/menus/interval-menu.ts';
import { navigation } from '../../src/navigation.ts';
import { quote } from '../../src/quote.ts';
import { priceScale } from '../../src/scales.ts';
import { symbolSearch } from '../../src/symbol-search.ts';
import { dark, themes } from '../../src/theme.ts';

const element = { nodeType: 1 };

/** What stands around a chart by itself, with its name in a message. */
const controls: Record<string, (options: object) => unknown> = {
  chartType: (options) => chartType({ available: [candles], ...options }),
  indicators: (options) => indicators({ available: [sma], ...options }),
  intervalMenu: (options) => intervalMenu(options),
  layouts: (options) => layouts({ store: { join() {} } as never, chart: 'main', ...options }),
  navigation: (options) => navigation(options),
  priceScale: (options) => priceScale(options),
  quote: (options) => quote(options),
  symbolSearch: (options) => symbolSearch({ search: async () => [], ...options }),
};

test.each(Object.entries(controls))('%s: "place" is a side of the row or an element of the page', (name, make) => {
  for (const place of ['top', 'end', element, undefined]) {
    expect(make({ place })).toBeTruthy();
  }
  const message = `${name}: "place" must be "top", "end" or an element of the page, got`;
  expect(() => make({ place: 'side' })).toThrow(new TypeError(`${message} "side"`));
  // Such as the element of a ref that is not in the page yet.
  expect(() => make({ place: null })).toThrow(new TypeError(`${message} object`));
});

test.each([
  ...Object.entries(controls),
  ['themes', (options: object) => themes({ available: { dark }, initial: 'dark', ...options })] as const,
])('%s: a typo in an option throws, and what is no object too', (name, make) => {
  expect(make({})).toBeTruthy();
  expect(() => make({ plce: 'top' })).toThrow(new TypeError(`${name}: unknown option "plce"`));
});

test('no button of navigation is said with `controls`, as everywhere', () => {
  expect(() => navigation({ place: false as never })).toThrow('navigation: "place"');
  expect(() => navigation({ controls: 0 as never })).toThrow(
    new TypeError('navigation: "controls" must be a boolean, got number'),
  );
});

test('no options at all, and layouts without its store', () => {
  for (const make of [quote, navigation, intervalMenu]) {
    expect(() => make(null as never)).toThrow(/: options must be an object$/);
  }
  expect(() => layouts({ chart: 'main' } as never)).toThrow('layouts: "store" has to be a layoutStore(…)');
  expect(() => layouts(undefined as never)).toThrow('layouts: options must be an object');
});
