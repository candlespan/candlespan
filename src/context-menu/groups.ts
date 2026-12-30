import type { MenuGroup } from '../module-types.ts';

const ORDER = ['orders', 'price', 'view', 'settings'] as const;

/** What several modules say about the same thing stands between the same lines, unless it has a title of its own. */
export function inOrder(groups: readonly MenuGroup[]): readonly MenuGroup[] {
  return ORDER.flatMap((about) => {
    const own = groups.filter((each) => (each.about ?? 'price') === about && each.items.length);
    const plain = own.filter(({ title }) => title === undefined).flatMap(({ items }) => items);
    return [...(plain.length ? [{ about, items: plain }] : []), ...own.filter(({ title }) => title !== undefined)];
  });
}
