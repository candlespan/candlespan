import { expect, test } from 'vitest';
import { inOrder } from '../../../src/context-menu/groups.ts';
import type { ContextItem, MenuGroup } from '../../../src/module-types.ts';

const item = (key: string): ContextItem => ({ key, label: key, run() {} });
const group = (about: MenuGroup['about'], keys: string, title?: string): MenuGroup => ({
  about,
  title,
  items: [...keys].map(item),
});
const read = (groups: readonly MenuGroup[]) =>
  groups.map(({ title = '', items }) => title + items.map(({ key }) => key).join(''));

test('orders first and settings last, whatever the order of the modules is', () => {
  expect(
    read(inOrder([group('settings', 's'), group('view', 'v'), group('orders', 'o'), group('price', 'p')])),
  ).toEqual(['o', 'p', 'v', 's']);
});

test('what is about the same thing stands together, and a group with a title for itself behind it', () => {
  expect(
    read(inOrder([group('view', 'a'), group(undefined, 'p'), group('view', 'bc', 'Scale '), group('view', 'd')])),
  ).toEqual(['p', 'ad', 'Scale bc']);
});

test('nothing is left of empty groups', () => {
  expect(inOrder([group('orders', ''), group('view', '', 'Empty')])).toEqual([]);
});
