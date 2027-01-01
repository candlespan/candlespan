import { button, BUTTON_HEIGHT, nameButton } from './controls/button.ts';
import { focusedIn, shielded } from './controls/element.ts';
import { foldedIn, type Folded } from './controls/folded.ts';
import { DOTS, icon } from './controls/icons.ts';
import { openMenu, type MenuItem, type OpenMenu } from './controls/menu.ts';
import type { MenuOpener } from './controls/menu-button.ts';
import { fromButton } from './controls/popup.ts';
import { CHANGED, setState } from './controls/state.ts';
import type { ChartModule } from './module-types.ts';

export type { ChartModule } from './module-types.ts';

const WIDTH = 270;

const isCapsule = (element: Element | null): element is HTMLElement =>
  (element as HTMLElement | null)?.dataset.part === 'capsule';

/**
 * Below a narrow chart the buttons stand in one line. Those that do not fit go into a list behind the button "More" at its
 * end, the last one of `modules` first. The interval stays, and so does a button with the look 'primary'.
 */
export function more(): ChartModule<'more'> {
  return {
    name: 'more',
    attach({ addElement, focus, text, watch }) {
      const root = shielded(null, 'div', { display: 'none', order: '1' }); // at the end, wherever the module stands in the list
      const opener = button(root, { 'aria-haspopup': 'menu', 'aria-expanded': 'false' });
      Object.assign(opener.style, { minWidth: BUTTON_HEIGHT, padding: '0' });
      icon(opener, DOTS, { pointerEvents: 'none', strokeWidth: '2.5' }, 24);
      let folded: readonly Folded[] = []; // as they stand in the row
      let taken: readonly { readonly element: HTMLElement; readonly folded: Folded; readonly display: string }[] = [];
      let open: OpenMenu | undefined;

      const items = (): MenuItem[] =>
        folded.map((each, i) => {
          const { label, icon, note, off, pressed } = each.look();
          return {
            key: String(i),
            label,
            icon,
            note,
            off,
            choice: pressed === undefined ? undefined : { is: 'toggle', on: pressed },
          };
        });
      const draw = () => open?.setContent({ name: text('More'), items: items() });
      const at: MenuOpener = {
        host: root,
        place: (width) => fromButton(width, opener),
        focus: () => opener.focus({ preventScroll: true }),
        back: { label: '', open: () => show() },
      };
      const show = () => {
        const hears = new AbortController();
        open = openMenu(
          root,
          { ...at.place(WIDTH), zIndex: '2' },
          { name: text('More'), items: items() },
          {
            pick: (key) => folded[Number(key)]?.press({ ...at, back: { label: text('Back'), open: show } }),
            close(hadFocus) {
              open = undefined;
              hears.abort();
              setState(opener, 'aria-expanded', false);
              if (hadFocus) {
                at.focus();
              }
            },
          },
        );
        // One that is disabled now must not be pressed in the list either.
        for (const { element } of taken) {
          element.addEventListener(CHANGED, draw, { signal: hears.signal });
        }
        setState(opener, 'aria-expanded', true);
      };
      opener.addEventListener('click', () => {
        // Beside the opener stands the list, or what one of its items has opened in its place.
        if (root.childElementCount === 1) {
          return show();
        }
        open?.close();
        for (const each of folded) {
          each.close?.();
        }
        at.focus();
      });

      /** The buttons, wherever they stand alone or share a capsule. */
      const partsOf = (row: HTMLElement) =>
        ([...row.children] as HTMLElement[]).flatMap((element) =>
          isCapsule(element) ? ([...element.children] as HTMLElement[]) : element,
        );

      const putBack = () => {
        for (const { element, folded, display } of taken) {
          element.style.display = display;
          folded.hide(false);
          if (isCapsule(element.parentElement)) {
            element.parentElement.style.display = 'flex';
          }
        }
        taken = [];
      };
      /** Always the same answer for the same width and the same buttons, so none goes and comes. */
      const fold = () => {
        const row = root.parentElement;
        // In a hidden chart nothing has a size.
        if (!row?.clientWidth) {
          return;
        }
        const before = folded;
        const active = focusedIn(root);
        putBack();
        const all = partsOf(row).flatMap((element) => {
          const folded = element === root ? undefined : foldedIn(element);
          return folded ? { element, folded, display: element.style.display } : [];
        });
        root.style.display = 'none';
        const isTooLong = () => row.scrollWidth > row.clientWidth;
        if (all.length && row.closest('[data-part=dock]') && isTooLong()) {
          root.style.display = 'block';
          while (isTooLong() && all.length) {
            const next = all.pop()!;
            next.folded.hide(true);
            // Or an empty one would still take a gap. What opens in it has its place from the dock.
            if (next.element.style.display !== 'none') {
              next.element.style.display = 'contents';
            }
            taken = [next, ...taken];
            const capsule = next.element.parentElement;
            if (
              isCapsule(capsule) &&
              [...capsule.children].every((child) => taken.some(({ element }) => element === child))
            ) {
              capsule.style.display = 'contents';
            }
          }
        }
        folded = taken.map((each) => each.folded);
        // The one with the focus is in the list now, or what it opened there has lost its place.
        const isLost = active && row.contains(active) && !active.getClientRects().length;
        const isSame = before.length === folded.length && before.every((each, i) => each === folded[i]);
        if (!isSame) {
          open?.close();
        }
        for (const each of before) {
          if (!folded.includes(each)) {
            each.close?.();
          }
        }
        if (isLost) {
          (folded.length ? at : { focus }).focus();
        }
      };

      // A frame later: the browser reports a size that changes again inside of the observer as an error of the page.
      const sizes = new ResizeObserver(() => requestAnimationFrame(() => root.isConnected && fold()));
      const buttons = new MutationObserver(() => observe());
      let row: HTMLElement | null = null;
      const observe = () => {
        row = root.parentElement;
        sizes.disconnect();
        buttons.disconnect();
        if (!row) {
          return;
        }
        for (const each of [row, ...row.children]) {
          if (each === row || isCapsule(each)) {
            buttons.observe(each, { childList: true });
          }
        }
        for (const each of [row, ...row.children, ...partsOf(row)]) {
          if (each !== root) {
            sizes.observe(each);
          }
        }
        fold();
      };
      addElement('end', root);
      // By then the chart has put it into its place.
      queueMicrotask(observe);
      watch(() => {
        nameButton(opener, text('More'));
        // What they say can be another text now, once their modules have heard of it too.
        queueMicrotask(draw);
      });
      return () => {
        open?.close();
        sizes.disconnect();
        buttons.disconnect();
        putBack();
      };
    },
  };
}
