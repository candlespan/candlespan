import { focusedIn, shielded } from '../controls/element.ts';
import { createPressGuard } from '../controls/meant.ts';
import { openMenu } from '../controls/menu.ts';
import { GAP } from '../controls/popup.ts';
import type { Point } from '../menu-rules.ts';
import type { MenuGroup } from '../module-types.ts';
import { inChart } from './place.ts';

const WIDEST = 320;
const NARROWEST = 180;

export interface OpenPopup {
  readonly element: HTMLElement;
  close(): void;
}

/** The part of the chart that is in the window, in CSS pixels of the chart: the page can have scrolled. */
function visiblePart(root: HTMLElement) {
  const [from, to] = [
    inChart(root, { clientX: 0, clientY: 0 }),
    inChart(root, { clientX: innerWidth, clientY: innerHeight }),
  ];
  return {
    top: Math.max(0, from.y),
    left: Math.max(0, from.x),
    right: Math.min(root.clientWidth, to.x),
    bottom: Math.min(root.clientHeight, to.y),
  };
}

/**
 * The menu at a point of the chart, all of it inside. `isAboutOrder`: solid, and no press or key that begins within
 * 500 ms counts, or the second click of a double click would pick an item.
 */
export function openAt(
  root: HTMLElement,
  { x, y }: Point,
  {
    name,
    groups,
    isAboutOrder,
  }: { readonly name: string; readonly groups: readonly MenuGroup[]; readonly isAboutOrder: boolean },
  on: { pick(run: () => void): void; closed(hadFocus: boolean): void },
): OpenPopup {
  // `data-scrolls`: a press or the wheel in it is none on the chart.
  const host = shielded(
    root,
    'div',
    { display: 'block', position: 'absolute', zIndex: '3' },
    { 'data-scrolls': '', 'data-part': 'context-menu' },
  );
  host.addEventListener('wheel', (event) => event.stopPropagation());
  // The menu key sends it once more when it goes up.
  host.addEventListener('contextmenu', (event) => event.preventDefault());
  const items = groups.flatMap(({ title, items }, group) =>
    items.map((item, i) => ({ ...item, key: `${group} ${i}`, line: !i && group > 0, heading: i ? undefined : title })),
  );
  const guard = createPressGuard();
  if (isAboutOrder) {
    guard.opened();
  }
  const menu = openMenu(
    host,
    { position: 'relative', width: 'max-content', minWidth: `${NARROWEST}px` },
    { name, items, solid: isAboutOrder, fromTop: true },
    {
      ...(isAboutOrder && { meant: guard.meant }),
      pick: (key) => on.pick(() => items.find((item) => item.key === key)!.run()),
      close(hadFocus) {
        host.remove();
        on.closed(hadFocus);
      },
    },
  );
  const { top, left, right, bottom } = visiblePart(root);
  const { element } = menu;
  element.style.maxWidth = `${Math.min(WIDEST, right - left - 2 * GAP)}px`;
  element.style.maxHeight = `${bottom - top - 2 * GAP}px`;
  const { offsetWidth: width, offsetHeight: height } = element;
  // On the other side of the point if it ends there, or else as far as it has to.
  const beside = (at: number, size: number, start: number, end: number) =>
    at + size <= end - GAP ? at : Math.max(start + GAP, at - size >= start + GAP ? at - size : end - GAP - size);
  Object.assign(host.style, { left: `${beside(x, width, left, right)}px`, top: `${beside(y, height, top, bottom)}px` });
  return { element: host, close: menu.close };
}

/** What had the focus in the chart before, or null for the chart itself. */
export function focusedPart(root: HTMLElement): HTMLElement | null {
  const focused = focusedIn(root) as HTMLElement | null;
  return focused && focused !== root && root.contains(focused) ? focused : null;
}
