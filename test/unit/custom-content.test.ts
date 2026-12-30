import { expect, test } from 'vitest';
import { customDialog } from '../../src/custom-dialog.ts';
import { customPanel } from '../../src/custom-panel.ts';

const kinds = { customPanel, customDialog };
const make = (kind: string, options: object) => () =>
  kinds[kind as keyof typeof kinds]({ name: 'news', title: 'News', content() {}, ...options } as never);

const both: [options: object, message: string][] = [
  [{ title: ' ' }, '"title" must be a text'],
  [{ content: 'text' }, '"content" must be a function'],
  [{ width: 0 }, '"width" must be a number above 0, got 0'],
  [{ width: NaN }, '"width" must be a number above 0, got NaN'],
  [{ keep: 1 }, '"keep" must be true or false'],
  [{ onOpenChange: true }, '"onOpenChange" must be a function'],
  [{ button: { look: 'big' } }, 'button: "look" must be "quiet" or "primary", got "big"'],
  [{ button: { onPress() {} } }, 'button: unknown option "onPress"'],
  [{ onClose() {} }, 'unknown option "onClose"'],
];
test.each([
  ...Object.keys(kinds).flatMap((kind) => both.map(([options, message]) => [kind, options, message] as const)),
  ['customPanel', { open: 'yes' }, '"open" must be true or false'],
  ['customPanel', { place: 'top' }, '"place" must be "side" or an element of the page'],
  ['customPanel', { beforeClose() {} }, 'unknown option "beforeClose"'],
  ['customDialog', { beforeClose: true }, '"beforeClose" must be a function'],
  ['customDialog', { open: true }, 'unknown option "open"'],
] as const)('%s with %o is a TypeError', (kind, options, message) => {
  expect(make(kind, options)).toThrow(new TypeError(`${kind} "news": ${message}`));
});

test.each(Object.keys(kinds))('%s: without a name a TypeError, and undefined is the default', (kind) => {
  expect(make(kind, { name: '' })).toThrow(new TypeError(`${kind}: "name" must be a text`));
  const options = { button: undefined, width: undefined, keep: undefined, onOpenChange: undefined };
  expect(make(kind, options)().name).toBe('news');
});
