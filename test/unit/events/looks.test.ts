import { expect, test } from 'vitest';
import { createLooks } from '../../../src/events/looks.ts';

test('the letter of a kind: ours, that of the page, or the first one of its name', () => {
  const chart = { text: (english: string) => english, reportError: () => {} };
  const { mark } = createLooks(
    chart,
    () => ({ rating: { mark: '★' } }),
    () => true,
  );
  // The last one is a name that every object has.
  expect(['split', 'news', 'rating', 'trade', 'constructor'].map(mark)).toEqual(['S', 'N', '★', 'T', 'C']);
});
