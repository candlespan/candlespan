import { hasTouch, nameButton } from './button.ts';
import { shielded } from './element.ts';
import { CHECK, icon, LOCK, RIGHT, STAR } from './icons.ts';
import { openList, type ListContent, type ListItem, type OpenList } from './list.ts';
import { matching, searchIn, type MenuSearch } from './menu-search.ts';
import { EDGE, popup } from './popup.ts';

const MUTED = 'var(--candlespan-muted-foreground)';

export interface MenuItem extends ListItem {
  /** Path data in a square of 24. In a list where others have one, an item without it shows the first letter of its label. */
  readonly icon?: string | undefined;
  /** The square of `icon`, if it is another one. */
  readonly box?: 16 | 24 | undefined;
  /** Missing: an action and no choice. A 'toggle' is on or off by itself, 'one' takes the choice from the others of its group. */
  readonly choice?: { readonly is: 'toggle' | 'one'; readonly on: boolean } | undefined;
  /** Why it cannot be picked now, '' if the label says it. Stands under the label. The item can still be reached. */
  readonly off?: string | undefined;
  /** Stands under the label of one that can be picked. */
  readonly note?: string | undefined;
  /** Why the trader does not have it. Stands below the note, with a lock at the end. It can be picked, unless it is `off`. */
  readonly locked?: string | undefined;
  /** The search finds these too. Nobody sees them. */
  readonly words?: string | undefined;
  /** A second button beside it, which is on or off by itself. A press leaves the list open. `label` is its whole name. */
  readonly star?: { readonly on: boolean; readonly label: string } | undefined;
  /** It opens another list in its place. */
  readonly leads?: boolean | undefined;
  /** A line above it: the next group begins here. */
  readonly line?: boolean | undefined;
  /** The name of the group that begins here, above it. */
  readonly heading?: string | undefined;
}

export interface MenuContent extends ListContent<MenuItem> {
  readonly itemStyle?: Partial<CSSStyleDeclaration> | undefined;
  /** A field above the items that leaves only what fits. Whether there is one is decided when the menu opens. */
  readonly search?: MenuSearch | undefined;
  /** The chart does not shine through: for a question that matters. */
  readonly solid?: boolean | undefined;
  /** It opens at its first item, and not at the one that is chosen: for a list of many choices and actions. */
  readonly fromTop?: boolean | undefined;
}

export interface OpenMenu extends OpenList<MenuItem, MenuContent> {
  readonly element: HTMLElement;
}

/**
 * A column of 16 px with a drawing in a square of `box`, or else with the first letter of `name`. A press goes to the
 * button around it, so none is lost when it is drawn anew.
 */
export function sign(
  parent: HTMLElement,
  path?: string,
  name = '',
  style: Partial<CSSStyleDeclaration> = {},
  box: 16 | 24 = 24,
): void {
  const column = {
    display: 'flex',
    flex: 'none',
    justifyContent: 'center',
    width: '16px',
    pointerEvents: 'none',
    color: MUTED,
  };
  const part = shielded(parent, 'span', { ...column, ...style }, { 'aria-hidden': 'true' });
  if (path) {
    icon(part, path, {}, box);
  } else {
    part.textContent = [...name][0] ?? '';
  }
}

/** `all` are the items of the list. They have the same columns, so that their texts begin at one place. */
function drawItem(
  element: HTMLElement,
  { label, icon: path, box, choice, leads, locked, off, note = off }: MenuItem,
  all: readonly MenuItem[],
): void {
  const isOff = off !== undefined;
  element.setAttribute('role', !choice ? 'menuitem' : choice.is === 'one' ? 'menuitemradio' : 'menuitemcheckbox');
  if (choice) {
    element.setAttribute('aria-checked', String(choice.on));
  } else {
    element.removeAttribute('aria-checked');
  }
  // Not `disabled`, which nobody can reach.
  element.setAttribute('aria-disabled', String(isOff));
  element.replaceChildren();
  const opacity = isOff ? '0.55' : '1';
  const hasIcons = all.some((each) => each.icon);
  // One column is enough when no item has both.
  const share = hasIcons && !all.some((each) => each.icon && each.choice);
  if (all.some((each) => each.choice) && !(share && path)) {
    sign(element, choice?.on ? CHECK : '', '', { opacity, color: 'inherit' }, 16);
  }
  if (hasIcons && (path || !share)) {
    sign(element, path, label, { opacity }, box);
  }
  const texts = shielded(element, 'span', { display: 'block', minWidth: '0', pointerEvents: 'none' });
  const block = { display: 'block', overflowWrap: 'anywhere' };
  shielded(texts, 'span', { ...block, opacity }).textContent = label;
  const small = { fontSize: '12px', lineHeight: '16px', fontWeight: '400', color: MUTED };
  for (const line of [note, locked]) {
    if (line) {
      shielded(texts, 'span', { ...block, ...small }).textContent = line;
    }
  }
  if (leads || locked) {
    sign(element, leads ? RIGHT : LOCK, '', { marginLeft: 'auto' });
  }
}

function drawStar(element: HTMLButtonElement, { on, label }: NonNullable<MenuItem['star']>): void {
  element.setAttribute('role', 'menuitemcheckbox');
  element.setAttribute('aria-checked', String(on));
  nameButton(element, label);
  element.replaceChildren();
  icon(element, STAR, { pointerEvents: 'none', ...(on ? { fill: 'currentColor' } : { color: MUTED }) });
}

/** One element per item, and the headings that some of them have. */
function grouped(
  items: readonly MenuItem[],
  elements: HTMLElement[],
  headings: (HTMLElement | undefined)[],
): HTMLElement[] {
  const starts = items.flatMap(({ line }, i) => (i && (line || headings[i]) ? [i] : []));
  if (!starts.length && !headings[0]) {
    return elements;
  }
  return [0, ...starts].flatMap((start, i) => {
    const heading = headings[start];
    const name = heading && { 'aria-labelledby': heading.id };
    const group = shielded(null, 'div', { display: 'block', flex: 'none' }, { role: 'group', ...name });
    if (heading) {
      group.append(heading);
    }
    group.append(...elements.slice(start, starts[i]));
    // A border, because forced colors leave out every background.
    const line = { display: 'block', flex: 'none', margin: '4px', borderTop: '1px solid var(--candlespan-border)' };
    return start && items[start]!.line ? [shielded(null, 'div', line, { role: 'separator' }), group] : [group];
  });
}

/** Opens a list in `host`, at the item that is chosen. See `openList` for what a press, a key and `on` do. */
export function openMenu(
  host: HTMLElement,
  style: Partial<CSSStyleDeclaration>,
  content: MenuContent,
  on: {
    pick(key: string): void;
    star?: ((key: string) => void) | undefined;
    meant?: ((event: MouseEvent, began?: number) => boolean) | undefined;
    close(hadFocus: boolean): void;
  },
): OpenMenu {
  const box = popup(host, { padding: `${EDGE}px`, ...style }, {}, content.solid);
  // The field stays while the items scroll under it.
  const scrolling = {
    display: 'flex',
    flexDirection: 'column',
    position: 'relative',
    overflow: 'auto',
    overscrollBehavior: 'contain',
  };
  const element = content.search ? shielded(box, 'div', scrolling) : box;
  // With the tabindex a press on its background leaves the focus inside. Safari gives it to no button that is clicked.
  for (const [name, value] of [
    ['role', 'menu'],
    ['tabindex', '-1'],
  ] as const) {
    element.setAttribute(name, value);
  }
  let whole = content;
  const showFound = () => {
    const items = matching(whole.items, search?.words ?? '');
    search?.show(items.length, whole.search);
    list.setContent(search ? { ...whole, items } : whole);
  };
  const search =
    content.search &&
    searchIn(box, element, content.search, {
      typed: showFound,
      pick() {
        const first = matching(whole.items, search!.words).find(({ off }) => off === undefined);
        if (!first) {
          return;
        }
        list.close();
        on.pick(first.key);
      },
    });
  let headings: (HTMLElement | undefined)[] = []; // above the items
  // Of its own, because several lists can be in one page.
  const id = `candlespan-${Math.random().toString(36).slice(2)}`;

  const list = openList<MenuItem, MenuContent>(
    element,
    host,
    content,
    {
      isSame: (a, b) => a.line === b.line && !a.heading === !b.heading && !a.star === !b.star,
      arrange(items, buttons, create) {
        const stars = items.map(({ key, star }) => star && create(key, () => on.star?.(key)));
        const rows = buttons.map((button, i) => {
          const star = stars[i];
          if (!star) {
            return button;
          }
          const row = shielded(null, 'div', { display: 'flex', flex: 'none' }, { role: 'none' });
          row.append(button, star);
          Object.assign(button.style, { flex: '1', width: 'auto', minWidth: '0' });
          Object.assign(star.style, { width: hasTouch() ? '44px' : '34px', padding: '0', justifyContent: 'center' });
          return row;
        });
        const look = {
          display: 'block',
          padding: '5px 10px 3px',
          fontSize: '12px',
          lineHeight: '18px',
          overflowWrap: 'anywhere',
          color: MUTED,
        };
        headings = items.map(({ heading }, i) =>
          heading ? shielded(null, 'div', look, { id: `${id}-${i}` }) : undefined,
        );
        element.replaceChildren(...grouped(items, rows, headings));
        return stars;
      },
      draw: ({ items, itemStyle }, buttons, stars) =>
        items.forEach((item, i) => {
          drawItem(buttons[i]!, item, items);
          if (item.star) {
            drawStar(stars[i]!, item.star);
          }
          if (item.heading) {
            headings[i]!.textContent = item.heading;
          }
          Object.assign(buttons[i]!.style, itemStyle);
        }),
    },
    {
      pick: on.pick,
      meant: on.meant,
      close(hadFocus) {
        const wasTyping = !!search?.hasFocus();
        box.remove();
        on.close(hadFocus || wasTyping);
      },
    },
  );
  // By then the caller has the list, and can change or close it when the page hears of the focus.
  queueMicrotask(() => {
    // With a finger the keyboard of the screen would cover the list.
    if (search && !hasTouch()) {
      search.focus();
    } else {
      list.focus(({ choice }) => !content.fromTop && choice?.is === 'one' && choice.on);
    }
  });
  const setContent = (next: MenuContent) => {
    whole = next;
    showFound();
  };
  return { ...list, element: box, setContent };
}
