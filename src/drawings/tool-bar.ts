import { button, hasTouch, nameButton } from '../controls/button.ts';
import { arrange, focusedIn, shielded } from '../controls/element.ts';
import { icon, LEFT, RIGHT } from '../controls/icons.ts';
import type { OpenMenu } from '../controls/menu.ts';
import { setState } from '../controls/state.ts';
import { openGroupList, type GroupItems } from './group-list.ts';

export interface BarItem {
  readonly key: string;
  readonly label: string;
  /** Without one it shows the first letter of its label. */
  readonly icon: string | undefined;
  /** Of the square that the icon is drawn in. Default 24. */
  readonly box?: 16 | undefined;
  /** Of a switch. */
  readonly pressed?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  /** What a narrow arrow beside it opens. */
  readonly more?: GroupItems | undefined;
  press(): void;
}

interface Made {
  readonly element: HTMLButtonElement;
  item: BarItem;
  drawn?: string | undefined;
  /** Both around `element` and beside it, once it has had a list. */
  withList?: { readonly row: HTMLElement; readonly arrow: HTMLButtonElement };
}

/** The bar at the left of the chart. */
export interface ToolBar {
  readonly element: HTMLElement;
  /** `groups` have a line between them, and the last one stands at the bottom. */
  show(
    name: string,
    groups: readonly (readonly BarItem[])[],
    fold: { readonly isFolded: boolean; readonly label: string; press(): void },
  ): void;
  /** The list that is open. */
  close(): void;
}

/**
 * One stop for Tab, with the arrow keys inside: up and down to the buttons, and to the right into the list of one.
 * `toggled`: after a list has opened or closed.
 */
export function createToolBar(toggled: (isOpen: boolean) => void): ToolBar {
  const [size, arrowWidth] = hasTouch() ? ['44px', '24px'] : ['34px', '14px'];
  const column = { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px' };
  const element = shielded(
    null,
    'div',
    { ...column, position: 'relative', height: '100%' },
    { role: 'toolbar', 'aria-orientation': 'vertical', 'data-part': 'drawing-tools' },
  );
  const upper = shielded(null, 'div', {
    ...column,
    flex: '0 1 auto',
    minHeight: '0',
    overflow: 'hidden auto',
    // It would cover the arrows, as the bar is only as wide as its buttons.
    scrollbarWidth: 'none',
  });
  // On a low chart some of them are below: then the last ones fade.
  const fade = () => {
    const hasMore = upper.scrollTop + upper.clientHeight < upper.scrollHeight - 1;
    upper.style.maskImage = hasMore ? 'linear-gradient(#000 calc(100% - 28px), transparent)' : '';
  };
  upper.addEventListener('scroll', fade);
  new ResizeObserver(fade).observe(upper);
  const lower = shielded(null, 'div', { ...column, flex: 'none', margin: 'auto 0 0' });
  const made = new Map<string, Made>();
  const lines: HTMLElement[] = [];
  let current = ''; // the one that Tab reaches
  let open: { readonly key: string; readonly menu: OpenMenu } | undefined;

  /** Without the arrows, and without what is in a list. */
  const buttons = () => {
    const own = new Set([...made.values()].map((each) => each.element));
    return [...element.querySelectorAll<HTMLButtonElement>('button')].filter((each) => own.has(each));
  };
  const reach = (key: string) => {
    current = key;
    for (const [each, { element }] of made) {
      element.tabIndex = each === key ? 0 : -1;
    }
  };

  const openList = (key: string) => {
    open?.menu.close();
    const { element: opener, item, withList } = made.get(key)!;
    const { arrow } = withList!;
    const menu = openGroupList(element, arrow, item.more!, {
      pick: (id) => made.get(key)!.item.more?.pick(id),
      star: (id) => made.get(key)!.item.more?.star(id),
      close(hadFocus) {
        open = undefined;
        setState(arrow, 'aria-expanded', false);
        if (hadFocus) {
          opener.focus({ preventScroll: true });
        }
        toggled(false);
      },
    });
    open = { key, menu };
    setState(arrow, 'aria-expanded', true);
    toggled(true);
  };
  // The list itself only hears of a press outside of the bar. Not before the press is over: with the list closed the buttons can move.
  element.addEventListener('click', ({ target }) => {
    if (!open) {
      return;
    }
    const own = [open.menu.element, made.get(open.key)!.withList!.arrow];
    if (!own.some((each) => each.contains(target as Node))) {
      open.menu.close();
    }
  });

  /** The button, or a row with it and the arrow of its list. */
  const inRow = (own: Made): HTMLElement => {
    const { key, more } = own.item;
    if (!more) {
      return own.element;
    }
    if (!own.withList) {
      const attributes = { 'aria-haspopup': 'menu', 'aria-expanded': 'false', tabindex: '-1' };
      const arrow = button(null, attributes, { color: 'muted-foreground' });
      const shape = { width: arrowWidth, height: size, minHeight: size, padding: '0', borderRadius: '7px' };
      Object.assign(arrow.style, shape);
      icon(arrow, RIGHT, { width: '11px', height: '11px', pointerEvents: 'none' }, 24);
      arrow.addEventListener('click', () => {
        if (open?.key !== key) {
          return openList(key);
        }
        open.menu.close();
        // The press has taken the focus from the list, and the arrow keys do not know the arrow.
        own.element.focus({ preventScroll: true });
      });
      own.withList = { row: shielded(null, 'div', { display: 'flex', flex: 'none' }, { role: 'none' }), arrow };
    }
    const { row, arrow } = own.withList;
    nameButton(arrow, more.label);
    arrange(row, [own.element, arrow]);
    return row;
  };

  const draw = (item: BarItem): Made => {
    let own = made.get(item.key);
    if (!own) {
      const created = button(null, {}, { color: 'muted-foreground' });
      const entry: Made = { element: created, item };
      created.addEventListener('click', () => entry.item.disabled || entry.item.press());
      created.addEventListener('focus', () => reach(item.key));
      made.set(item.key, (own = entry));
    }
    own.item = item;
    const drawn = item.icon ?? [...item.label][0] ?? '';
    if (own.drawn !== drawn) {
      own.drawn = drawn;
      own.element.replaceChildren();
      if (item.icon) {
        icon(own.element, item.icon, { pointerEvents: 'none' }, item.box ?? 24);
      } else {
        own.element.textContent = drawn;
      }
    }
    nameButton(own.element, item.label);
    if (item.pressed === undefined) {
      own.element.removeAttribute('aria-pressed');
    } else {
      setState(own.element, 'aria-pressed', item.pressed);
    }
    setState(own.element, 'aria-disabled', item.disabled === true);
    return own;
  };

  const line = (i: number) =>
    (lines[i] ??= shielded(
      null,
      'div',
      {
        display: 'block',
        flex: 'none',
        width: '20px',
        // In the middle of a button.
        margin: `4px calc((${size} - 20px) / 2)`,
        borderTop: '1px solid var(--candlespan-border)',
      },
      { role: 'separator' },
    ));

  element.addEventListener('keydown', (event) => {
    const all = buttons();
    const at = all.indexOf(focusedIn(element) as HTMLButtonElement);
    const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: -1 }[event.key];
    if (at < 0 || event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    // It has the focus, so it is the one that Tab reaches.
    if (event.key === 'ArrowRight' && made.get(current)!.item.more) {
      openList(current);
    } else if (next === undefined) {
      return;
    } else {
      all.at(next % all.length)!.focus();
    }
    // Not for the chart or the page, which would scroll.
    event.preventDefault();
    event.stopPropagation();
  });

  return {
    element,
    show(name, groups, { isFolded, label, press }) {
      element.setAttribute('aria-label', name);
      const hadFocus = element.contains(focusedIn(element));
      const items = isFolded ? [] : groups.flat();
      if (open) {
        const more = items.find(({ key }) => key === open!.key)?.more;
        if (more) {
          open.menu.setContent({ name: more.label, items: more.items });
        } else {
          open.menu.close();
        }
      }
      const fold = draw({ key: 'fold', label, icon: isFolded ? RIGHT : LEFT, press }).element;
      const shape = { padding: '0', minHeight: size, height: size, width: size };
      // Folded it is a narrow strip, and all of it is the button.
      Object.assign(
        fold.style,
        isFolded ? { ...shape, width: '16px', height: '100%', borderRadius: '0' } : { ...shape, borderRadius: size },
      );
      // With arrows all buttons stand at the left, one below the other.
      const hasLists = items.some(({ more }) => more);
      element.style.padding = isFolded ? '0' : hasLists ? '6px 1px 6px 5px' : '6px 5px';
      for (const each of [element, upper, lower]) {
        each.style.alignItems = hasLists ? 'flex-start' : 'center';
      }
      if (isFolded) {
        arrange(element, [fold]);
      } else {
        const drawn = groups.map((group) =>
          group.map((item) => {
            const own = draw(item);
            Object.assign(own.element.style, shape, { borderRadius: size });
            return inRow(own);
          }),
        );
        const last = drawn.pop() ?? [];
        arrange(
          upper,
          drawn.filter(({ length }) => length).flatMap((group, i) => (i ? [line(i), ...group] : group)),
        );
        arrange(lower, [...last, fold]);
        arrange(element, [upper, lower, ...(open ? [open.menu.element] : [])]);
        fade();
      }
      const shown = buttons();
      if (!shown.some((each) => each === made.get(current)?.element)) {
        reach([...made].find(([, own]) => own.element === shown[0])![0]);
      } else {
        reach(current);
      }
      if (hadFocus && !element.contains(focusedIn(element))) {
        fold.focus({ preventScroll: true });
      }
    },
    close: () => open?.menu.close(),
  };
}
