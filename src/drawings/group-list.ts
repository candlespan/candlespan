import { openMenu, type MenuItem, type OpenMenu } from '../controls/menu.ts';
import { GAP } from '../controls/popup.ts';

/** The tools of a group. */
export interface GroupItems {
  /** The name of the group. */
  readonly label: string;
  readonly items: readonly MenuItem[];
  pick(key: string): void;
  star(key: string): void;
}

/** Opens the list of a group beside the bar and over the plot. It stands in the bar itself, as the part with the buttons scrolls and would cut it off. */
export function openGroupList(
  bar: HTMLElement,
  arrow: HTMLElement,
  { label, items }: GroupItems,
  on: { pick(key: string): void; star(key: string): void; close(hadFocus: boolean): void },
): OpenMenu {
  const place = { left: 'calc(100% + 4px)', width: '232px', maxHeight: `calc(100% - ${2 * GAP}px)`, zIndex: '2' };
  const menu = openMenu(
    bar,
    place,
    { name: label, items },
    {
      pick: on.pick,
      star: on.star,
      close(hadFocus) {
        sizes.disconnect();
        on.close(hadFocus);
      },
    },
  );
  const { element } = menu;
  const put = () => {
    const [around, own] = [bar.getBoundingClientRect(), arrow.getBoundingClientRect()];
    // The page may show the chart larger or smaller than it is.
    const beside = ((own.top - around.top) * bar.offsetHeight) / around.height;
    const lowest = bar.offsetHeight - GAP - element.offsetHeight;
    element.style.top = `${Math.max(GAP, Math.min(beside, lowest))}px`;
  };
  put();
  const sizes = new ResizeObserver(put);
  for (const each of [bar, element]) {
    sizes.observe(each);
  }
  return menu;
}
