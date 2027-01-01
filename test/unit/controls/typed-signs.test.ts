// What a field for a number makes of the signs of other keyboards.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Field } from '../../../src/controls/inputs.ts';
import { settingsField } from '../../../src/controls/settings-field.ts';
import { stubPage } from '../../helpers/stub-page.ts';

let page: ReturnType<typeof stubPage>;
beforeEach(() => void (page = stubPage()));
afterEach(() => vi.unstubAllGlobals());

function read(type: 'number' | 'integer' | 'percent', typed: string) {
  const input: Field = { type, label: 'Size', default: 1 };
  const field = settingsField(page.createElement('div') as unknown as HTMLElement, 'id', 'size', input, () => {});
  (field.control as HTMLInputElement).value = typed;
  return field.read();
}

test('wide digits and signs, and the real minus sign', () => {
  expect(['１２３', '１２３．５', '１２３，５', '－５', '−5', '−０．５'].map((typed) => read('number', typed))).toEqual(
    [123, 123.5, 123.5, -5, -5, -0.5],
  );
  expect(['１２', '−3'].map((typed) => read('integer', typed))).toEqual([12, -3]);
  expect(['５０％', '５０', '50%', '−50 %'].map((typed) => read('percent', typed))).toEqual([0.5, 0.5, 0.5, -0.5]);
  // No whole number, also with a wide comma: 1,000 would be taken for 1.
  expect(read('integer', '１，０００')).toBe(0.5);
});

test('what only looks like a number stays none', () => {
  for (const typed of ['½', '5½', '5²', '①', '⒈', '𝟏𝟐', '１２３。５', '−', '', '　']) {
    expect(read('number', typed), typed).toBeNaN();
  }
});
