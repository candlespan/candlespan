import { expect, test } from 'vitest';
import { rowItems } from '../../../src/context-menu/row-items.ts';
import type { LegendRow } from '../../../src/module-types.ts';

globalThis.document ??= { body: null } as never;

const text = (english: string) => `${english}!`;

test('the buttons of a row as words, and the removal last', () => {
  const pressed: string[] = [];
  const action = (icon: NonNullable<LegendRow['actions']>[number]['icon']) => ({
    icon,
    label: `${icon} of EMA`,
    run: () => void pressed.push(icon),
  });
  const items = rowItems(
    { label: 'EMA', values: [], actions: [action('remove'), action('settings'), action('hide'), action('undo')] },
    text,
  );
  expect(items.map(({ key, label }) => [key, label])).toEqual([
    ['settings', 'Settings!'],
    ['hide', 'Hide!'],
    ['undo', 'undo of EMA'],
    ['remove', 'Remove!'],
  ]);
  for (const { run } of items) run();
  expect(pressed).toEqual(['settings', 'hide', 'undo', 'remove']);
});

test('without buttons there is no menu', () => {
  expect(rowItems({ label: 'Volume', values: [] }, text)).toEqual([]);
});

test('two buttons with one icon are two items', () => {
  const again = (label: string) => ({ icon: 'again' as const, label, run() {} });
  expect(
    new Set(rowItems({ label: 'EMA', values: [], actions: [again('One'), again('Two')] }, text).map(({ key }) => key))
      .size,
  ).toBe(2);
});
