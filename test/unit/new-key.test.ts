import { expect, test } from 'vitest';
import { newKey } from '../../src/new-key.ts';

test('16 characters that fit into a URL, and 1,000 of them are different', () => {
  const keys = Array.from({ length: 1000 }, newKey);
  for (const key of keys) {
    expect(key).toMatch(/^[\w-]{16}$/);
  }
  expect(new Set(keys).size).toBe(1000);
});
