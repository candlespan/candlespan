import { expect, test } from 'vitest';
import { messageRows } from '../../../src/chart/module-messages.ts';

test('failed, then notices, then loading', () => {
  const messages = { failed: ['Orders'], loading: ['volume'], notices: ['Orders: not live'] };
  expect(messageRows(messages, {})).toEqual([
    { label: 'Orders: error' },
    { label: 'Orders: not live' },
    { label: 'volume: loading' },
  ]);
  expect(messageRows({ failed: [], loading: [], notices: [] }, {})).toEqual([]);
});

test('titles are translated, notices are not', () => {
  const texts = {
    Orders: 'Zlecenia',
    '{module}: error': '{module}: błąd',
    '{module}: loading': '{module}: ładowanie',
    'Not live': 'Nieaktualne',
  };
  const rows = messageRows({ failed: ['Orders'], loading: ['Orders'], notices: ['Not live'] }, { texts });
  expect(rows.map(({ label }) => label)).toEqual(['Zlecenia: błąd', 'Not live', 'Zlecenia: ładowanie']);
});
