import type { ContextItem, MenuGroup, MenuPart, MenuPlace } from '../../src/module-types.ts';
import type { FakeChart } from './fake-module.ts';

export const placeIn = (area: MenuPlace['area'], price: number | null = 100): MenuPlace => ({
  area,
  price,
  time: null,
});

/** What the modules of a chart have for a place, and for what is selected without one. */
export function groupsOf({ parts }: FakeChart, place?: MenuPlace): readonly MenuGroup[] {
  return ([...parts.keys()] as MenuPart[]).flatMap((part) => (place ? part.items?.(place) : part.selected?.()) ?? []);
}

/** 'Lock', '✓ Percent', '– Price' for one that cannot be pressed now. */
export const written = (items: readonly ContextItem[]) =>
  items.map(({ label, choice, off }) => `${off === undefined ? '' : '– '}${choice?.on ? '✓ ' : ''}${label}`);

export function press(items: readonly ContextItem[], key: string): void {
  const item = items.find((each) => each.key === key);
  if (!item) {
    throw new Error(`There is no item "${key}"`);
  }
  item.run();
}
