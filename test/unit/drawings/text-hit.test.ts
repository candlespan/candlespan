// A press on a painted text. Of the helper each character is 7 px wide.
import { expect, test, vi } from 'vitest';
import { textHit } from '../../../src/drawings/chart/text-hit.ts';
import type { TextShape } from '../../../src/drawings/tools/define.ts';
import { fakeDocument } from '../../helpers/fake-element.ts';

vi.stubGlobal('document', fakeDocument);

/** Where on the line through its middle it is taken, 70 px of text at x 100. */
const taken = (shape: Partial<TextShape>, y = 50) => {
  const isOn = textHit();
  const on = Array.from({ length: 300 }, (_, x) => x).filter((x) =>
    isOn({ text: 'ten digits', at: [100, 50], color: 'red', ...shape }, 'serif', x, y),
  );
  return on.length ? [on[0], on.at(-1)] : null;
};

test('it is taken as wide as it is painted, with its background, on the side where it stands', () => {
  expect(taken({})).toEqual([98, 172]);
  expect(taken({ align: 'center' })).toEqual([63, 137]);
  expect(taken({ align: 'right' })).toEqual([28, 102]);
});

test('and as high as its size', () => {
  expect([taken({}, 57) !== null, taken({}, 59), taken({}, 41)]).toEqual([true, null, null]);
  expect([taken({ size: 32 }, 70) !== null, taken({ size: 32 }, 72)]).toEqual([true, null]);
});
