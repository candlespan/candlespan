import { afterEach, expect, test, vi } from 'vitest';
import { priceFormat } from '../../../src/chart/price-format.ts';
import { ownItems } from '../../../src/context-menu/own-items.ts';
import type { MenuControls } from '../../../src/context-menu/place.ts';
import type { ModuleChart } from '../../../src/module-types.ts';
import { stubPage } from '../../helpers/stub-page.ts';

afterEach(() => vi.unstubAllGlobals());

const PRICE = 65_717.76;
const euros = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });

/** What "Copy price" gives to the clipboard. */
function copied(locale: string, format?: (price: number) => string) {
  stubPage();
  const writeText = vi.fn<(text: string) => Promise<void>>(async () => {});
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  const chart = {
    text: (english: string) => english,
    main: { format: priceFormat({ priceAxis: { format, margin: 0.1, minWidth: 56 } }, 0.01, locale) },
    addElement: () => () => {},
    watch: (listener: (state: object) => void) => listener({ language: { locale } }),
  } as unknown as ModuleChart;
  const controls = {
    chart: { viewState: { manualRange: null }, hasPriceAxis: () => true, hasOwnFormat: () => !!format },
  } as unknown as MenuControls;
  const [group] = ownItems(chart)(controls, { area: 'plot', price: PRICE, time: null });
  group!.items[0]!.run();
  return writeText.mock.calls[0]![0];
}

test('a price is copied without the signs between its thousands', () => {
  expect([copied('en-US'), copied('de-DE'), copied('pl-PL')]).toEqual(['65717.76', '65717,76', '65717,76']);
});

test('what the page has written is copied as it is, whatever the language of the chart', () => {
  expect(copied('de-DE', (price) => price.toFixed(2))).toBe('65717.76');
  expect(copied('en-US', euros.format)).toBe(euros.format(PRICE));
});
