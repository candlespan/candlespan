import { expect, test } from 'vitest';
import { switched } from '../../src/keyed.ts';

test('a press on a star adds an entry at the end, and the next one takes only that one away', () => {
  const [ray, arrow] = [{ key: 'ray' }, { key: 'arrow' }];
  expect(switched([ray], 'arrow')).toEqual([ray, arrow]);
  expect(switched([ray, arrow], 'ray')).toEqual([arrow]);
  expect(switched([arrow], 'arrow')).toEqual([]);
});
