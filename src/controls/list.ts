import { focusedIn, shielded } from './element.ts';
import { onLeave } from './leave.ts';
import { ownPress } from './press.ts';
import { fadeIn, itemStyle, markItem } from './popup.ts';

export interface ListItem {
  /** What it is about, when its label can change. `pick` gives it back. */
  readonly key: string;
  readonly label: string;
}

export interface ListContent<Item extends ListItem> {
  readonly name: string; // of the list, for a screen reader
  readonly items: readonly Item[];
}

export interface OpenList<Item, Content> {
  /** The same keys in other words or with other marks: the focus stays. */
  setContent(content: Content): void;
  /** Gives the focus to the first item that `is` it, or else to the first one. */
  focus(is?: (item: Item) => unknown): void;
  close(): void;
}

type Buttons = readonly (HTMLButtonElement | undefined)[];

/** What stands in a list. Its items are buttons, and it can have a second button beside each. */
export interface ListLook<Item extends ListItem, Content extends ListContent<Item>> {
  /** Whether both need the same elements, when their keys are the same. */
  isSame?(a: Item, b: Item): boolean;
  /** Puts the buttons of the items into the list. Returns those beside them, made with `create`. */
  arrange(
    items: readonly Item[],
    buttons: readonly HTMLButtonElement[],
    create: (key: string, run: () => void) => HTMLButtonElement,
  ): Buttons | void;
  /** Writes what is new, with every content. */
  draw(content: Content, buttons: readonly HTMLButtonElement[], beside: Buttons): void;
}

type Meant = (event: MouseEvent, began?: number) => boolean;

function createItem(run: (event: PointerEvent) => void, meant: Meant | undefined): HTMLButtonElement {
  const look = { ...itemStyle(), alignItems: 'center', gap: '8px', fontWeight: '500' };
  const element = shielded(null, 'button', look, { type: 'button', tabindex: '-1' });
  element.addEventListener('focus', () => markItem(element, 'next'));
  element.addEventListener('blur', () => markItem(element, 'none'));
  element.addEventListener('pointermove', ({ pointerType }) => {
    if (pointerType === 'mouse' && focusedIn(element) !== element) {
      element.focus({ preventScroll: true });
    }
  });
  const pick = (event: PointerEvent) => element.getAttribute('aria-disabled') !== 'true' && run(event);
  // Not in every list: a list can make its items anew under a finger, and then their keys say what was pressed.
  if (meant) {
    ownPress(element, meant, pick);
  } else {
    element.addEventListener('click', pick);
  }
  return element;
}

/**
 * Makes a list of `list`, a popup that is in the page. A press in `host` is none outside of the list, and it hears the
 * keys. `close` comes once, whatever closes the list, and says whether the focus was in it. A pick closes it first.
 * The press that opens it picks nothing, also if an item comes to lie under it. Nor does one that is not `meant`.
 */
export function openList<Item extends ListItem, Content extends ListContent<Item>>(
  list: HTMLElement,
  host: HTMLElement,
  content: Content,
  look: ListLook<Item, Content>,
  on: { pick(key: string): void; close(hadFocus: boolean): void; meant?: Meant | undefined },
): OpenList<Item, Content> {
  let shown: Content | undefined;
  let items: readonly Item[] = []; // of `shown`
  let elements: readonly HTMLButtonElement[] = []; // of its items
  let beside: Buttons = [];
  let wanted = content;
  let drawing = false;
  let pressed: string | undefined; // the key of the item that a press began on, '' next to the items
  let closed = false;

  const close = (hadFocus = list.contains(focusedIn(list))) => {
    if (closed) {
      return;
    }
    closed = true;
    stay();
    host.removeEventListener('keydown', onKey);
    list.remove();
    on.close(hadFocus);
  };

  const isBeside = () => beside.includes(focusedIn(list) as HTMLButtonElement);
  /** The item that has the focus, or the button beside it. -1 is the list itself, or something outside of it. */
  const focusedAt = () => (isBeside() ? beside : elements).indexOf(focusedIn(list) as HTMLButtonElement);

  /** Scrolls the list as far as it has to, and never the page. */
  const focusOn = (element = list) => {
    const { offsetTop: top, offsetHeight: height } = element;
    if (element !== list) {
      list.scrollTop = Math.min(top, Math.max(list.scrollTop, top + height - list.clientHeight));
    }
    // Last, because it runs code of the page, which may change the list.
    element.focus({ preventScroll: true });
  };

  /**
   * Whether a press is one on this item. The order can have changed under a finger, or the list has opened under it, and
   * then the press was not in the list. A key has no `detail`. A screen reader has no `pointerType` and may press nothing before.
   */
  const isMeant = (key: string, event: PointerEvent) =>
    !event.detail || (pressed ?? (event.pointerType ? '' : key)) === key;

  const create = (key: string, run: () => void) => createItem((event) => isMeant(key, event) && run(), on.meant);

  const draw = (next: Content) => {
    const old = items;
    const isNew =
      old.length !== next.items.length ||
      next.items.some((item, i) => item.key !== old[i]!.key || look.isSame?.(item, old[i]!) === false);
    const was = focusedAt();
    const focused = old[was];
    const wasBeside = isBeside();
    shown = next;
    items = next.items;
    list.setAttribute('aria-label', next.name);
    if (isNew) {
      // Or the focus would be nowhere, and a dialog of the page that keeps it would take it.
      if (focused) {
        focusOn(list);
      }
      elements = items.map(({ key }) =>
        create(key, () => {
          close();
          on.pick(key);
        }),
      );
      beside = look.arrange(items, elements, create) ?? [];
    }
    look.draw(next, elements, beside);
    if (isNew && focused) {
      const at = items.findIndex(({ key }) => key === focused.key);
      focusOn((wasBeside && beside[at]) || (elements[at] ?? elements[was] ?? elements.at(-1)));
    }
  };

  /** The page may call it again out of a change of the focus. The newest content wins. */
  const setContent = (next: Content) => {
    wanted = next;
    if (drawing) {
      return;
    }
    drawing = true;
    while (shown !== wanted) {
      draw(wanted);
    }
    drawing = false;
  };

  const onKey = (event: KeyboardEvent) => {
    const { key } = event;
    // A held Enter would open and pick again and again.
    if (key === 'Enter' && event.repeat) {
      return event.preventDefault();
    }
    // Tab goes on from where its owner puts the focus.
    if (key === 'Tab') {
      return close();
    }
    const at = focusedAt();
    // A letter goes to the next item that begins with it.
    const letter =
      /^\S$/.test(key) && !event.ctrlKey && !event.metaKey && !event.altKey ? key.toLowerCase() : undefined;
    const found = [...items, ...items].findIndex(
      ({ label }, i) => letter && i > at && label.toLowerCase().startsWith(letter),
    );
    const next =
      { ArrowDown: at + 1, ArrowUp: Math.max(at, 0) - 1, Home: 0, End: -1 }[key] ?? (found < 0 ? undefined : found);
    const across = { ArrowRight: beside, ArrowLeft: elements }[key]?.[at];
    if (key === 'Escape') {
      close();
    } else if (across) {
      across.focus();
    } else if (next === undefined) {
      return;
    } else {
      const to = next % elements.length;
      // Down the row of the second ones, for whoever sets several.
      const second = isBeside() && !letter ? beside.at(to) : undefined;
      (second ?? elements.at(to))?.focus();
    }
    // Not for the page: the same Escape could close the dialog that the chart is in.
    event.preventDefault();
    event.stopPropagation();
  };

  // The press decides where the focus goes.
  const stay = onLeave([host], () => close(false));
  host.addEventListener('keydown', onKey);
  list.addEventListener('pointerdown', ({ target }) => {
    pressed = items.find((_, i) => [elements[i], beside[i]].some((each) => each?.contains(target as Node)))?.key ?? '';
  });
  list.addEventListener('click', () => (pressed = undefined));
  // A list that has nothing to scroll would scroll the page, which brings the chart under the pointer. WebKit gives that the same wheel.
  const wheel = (event: WheelEvent) => {
    if (!event.ctrlKey && list.scrollHeight <= list.clientHeight) {
      event.preventDefault();
    }
  };
  list.addEventListener('wheel', wheel, { passive: false });
  setContent(content);
  fadeIn(list);
  return {
    setContent,
    focus: (is = () => true) => focusOn(elements[items.findIndex(is)] ?? elements[0]),
    close: () => close(),
  };
}
