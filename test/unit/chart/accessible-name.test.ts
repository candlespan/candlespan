import { expect, test } from 'vitest';
import { AccessibleName, type Named } from '../../../src/chart/accessible-name.ts';
import { DomPage } from '../../helpers/fake-dom.ts';

/** The name of a chart that has the focus, so that it keeps its price and says of what time that is. */
function focusedChart() {
  const root = new DomPage().createElement('div');
  const name = new AccessibleName(root as unknown as HTMLElement, () => {});
  root.focus();
  root.fire('focus');
  const show = (changes: Partial<Named>) => {
    name.show({ name: 'Acme', interval: '1h', timezone: 'Asia/Tokyo', language: { locale: 'de' }, ...changes });
    return root.getAttribute('aria-label');
  };
  return { show };
}
const priceAt = (text: string, time: string) => ({ text, time: Date.parse(`2026-12-24T${time}Z`) });

test('the time of the price is on the clock of the chart, not on that of the device', () => {
  expect(focusedChart().show({ price: priceAt('102,50', '17:30:05') })).toBe('Acme, 1h, 102,50 at 02:30:05');
  expect(focusedChart().show({ price: priceAt('102,50', '17:30:05'), timezone: 'America/New_York' })).toBe(
    'Acme, 1h, 102,50 at 12:30:05',
  );
});

test('another time zone is read out at once, while a new price alone waits', () => {
  const { show } = focusedChart();
  show({ price: priceAt('102,50', '17:30:05') });
  expect(show({ price: priceAt('103,00', '17:31:00') })).toBe('Acme, 1h, 102,50 at 02:30:05');
  expect(show({ price: priceAt('103,00', '17:31:00'), timezone: 'UTC' })).toBe('Acme, 1h, 103,00 at 17:31:00');
});

test('a delayed price is read out without the time of now, and a delay that ends at once', () => {
  const { show } = focusedChart();
  const price = priceAt('102,50', '17:30:05');
  expect(show({ price, delayed: 'Delayed by 15 min' })).toBe('Acme, 1h, 102,50, Delayed by 15 min');
  expect(show({ price })).toBe('Acme, 1h, 102,50 at 02:30:05');
});
