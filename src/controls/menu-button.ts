import { button, BUTTON_HEIGHT, hasTouch, nameButton } from './button.ts';
import { setKind, type Kind } from './capsule.ts';
import { shielded } from './element.ts';
import { foldable } from './folded.ts';
import { DOWN, icon, LEFT } from './icons.ts';
import { openMenu, sign, type MenuItem, type OpenMenu } from './menu.ts';
import type { MenuSearch } from './menu-search.ts';
import { NARROW, RAIL, watchNarrow } from './narrow.ts';
import type { ModuleChart } from '../module-types.ts';
import type { ControlPlace } from './place.ts';
import { fromButton } from './popup.ts';
import { setState } from './state.ts';
import { pageOpener, type Surface } from './surface.ts';

export interface MenuButtonContent {
  readonly name: string; // of the list: 'Chart type'
  readonly caption: string; // on the button: 'Line'
  /** The whole name of the button, also under the mouse: 'Chart type: Line'. Missing: the caption is it. */
  readonly label?: string | undefined;
  readonly icon?: string | undefined; // as in MenuItem. Missing: the first letter of the caption. '': none
  /** What the caption can be. The button is as wide as the longest one, so that no choice moves what stands beside it. */
  readonly captions?: readonly string[] | undefined;
  /** In a narrow row the caption stays and the icon goes. For a caption of up to 5 letters that says a state. */
  readonly word?: boolean | undefined;
  /** The icon says something that the caption does not, so it is also there beside a word. */
  readonly alert?: boolean | undefined;
  readonly items: readonly MenuItem[];
  /** For a list that is too long to read. */
  readonly search?: MenuSearch | undefined;
}

export interface MenuButton {
  readonly element: HTMLElement; // for addElement('end', …), or in an element there that has no `position`
  readonly opener: MenuOpener;
  readonly isOpen: boolean;
  show(content: MenuButtonContent): void; // also while the list is open
  /** The list, in the place of what an item of it has opened. */
  open(at: MenuOpener): void;
  close(): void;
  destroy(): void;
}

/** For what an item opens at the button. */
export interface MenuOpener {
  readonly host: HTMLElement;
  place(width: number): Partial<CSSStyleDeclaration>;
  focus(): void;
  /** The list before it, which this one stands in the place of. */
  readonly back?: { readonly label: string; open(): void } | undefined;
}

/** The key of the item that leads back. */
const BACK = '\0back';

/**
 * `phone`: only the icon in a narrow row, or only the caption with `word`, and items of 44 px for a finger. Without it that
 * happens only in a rail. `stays`: also where `more` takes other buttons away. `kind`: how it stands in a wide row, as
 * nothing but a word or nothing but an icon.
 */
export function menuButton(
  {
    width,
    phone,
    stays,
    kind,
    pick,
    star,
    toggled,
  }: {
    readonly width: number;
    readonly phone: boolean;
    readonly stays?: boolean;
    readonly kind?: Kind;
    pick(key: string, opener: MenuOpener): void;
    star?(key: string): void;
    /** After the list has opened, and after it has closed, before `pick`. */
    toggled?(isOpen: boolean): void;
  },
  content: MenuButtonContent,
): MenuButton {
  const root = shielded(null, 'div', { display: 'block' });
  setKind(root, kind);
  const opener = button(root, { 'aria-haspopup': 'menu', 'aria-expanded': 'false' });
  // For a finger, also with a word like `%`. With icon and caption it is wider anyway.
  opener.style.minWidth = BUTTON_HEIGHT;
  let narrow = false;
  let open: OpenMenu | undefined;
  let openedAt: MenuOpener | undefined;
  let back: MenuOpener['back'];

  const draw = () => {
    const hasWord = narrow ? content.word : kind !== 'icon' && content.caption !== '';
    const { caption, captions = [], label = phone || !hasWord ? caption : undefined, icon: path, alert } = content;
    opener.replaceChildren();
    if (path !== '' && (!hasWord || (!narrow && (kind !== 'word' || alert)))) {
      sign(opener, path, caption);
    }
    if (hasWord) {
      const words = shielded(opener, 'span', { pointerEvents: 'none' });
      words.textContent = caption;
      // Not without them: WebKit draws a text that is centered a little beside its place.
      if (captions.length) {
        words.style.textAlign = 'center';
      }
      for (const each of captions) {
        shielded(words, 'span', { display: 'block', height: '0', visibility: 'hidden' }).textContent = each;
      }
    }
    if (!narrow && !kind) {
      icon(opener, DOWN, { color: 'var(--candlespan-muted-foreground)', pointerEvents: 'none' });
    }
    opener.style.padding = narrow || !hasWord ? '3px 9px' : '3px 13px';
    if (label) {
      nameButton(opener, label);
    } else {
      for (const name of ['title', 'aria-label']) {
        opener.removeAttribute(name);
      }
    }
    // Once the buttons in front of this one have changed too. In a hidden chart nothing has a place.
    // shortcut: a row that only breaks at another place leaves the list where it is, observe the button if somebody sees it.
    requestAnimationFrame(
      () => open && openedAt === own && opener.offsetWidth && Object.assign(open.element.style, place(width)),
    );
  };

  const list = () => ({
    ...content,
    items: back
      ? [
          { key: BACK, label: back.label, icon: LEFT },
          ...content.items.map((item, i) => (i ? item : { ...item, line: true })),
        ]
      : content.items,
    itemStyle: phone && hasTouch() ? { minHeight: '44px' } : undefined,
  });
  const place = (width: number) => fromButton(width, opener);
  const returnFocus = () => opener.focus({ preventScroll: true });
  const own: MenuOpener = { host: root, place, focus: returnFocus };

  opener.addEventListener('click', () => {
    if (open) {
      open.close();
      // In Safari the press has taken it from the list and has given it to nobody.
      return returnFocus();
    }
    openAt(own);
  });
  const openAt = (at: MenuOpener) => {
    open?.close();
    ({ back } = at);
    openedAt = at;
    // Over the settings of an indicator.
    open = openMenu(at.host, { ...at.place(width), zIndex: '2' }, list(), {
      pick: (key) => (key === BACK ? at.back!.open() : pick(key, at)),
      star,
      close(hadFocus) {
        open = undefined;
        setState(opener, 'aria-expanded', false);
        if (hadFocus) {
          at.focus();
        }
        toggled?.(false);
      },
    });
    setState(opener, 'aria-expanded', true);
    toggled?.(true);
  };
  if (!stays) {
    foldable(root, {
      look: () => ({
        label: content.name,
        icon: content.icon,
        note: content.caption === content.name ? undefined : content.caption,
      }),
      press: openAt,
      close: () => open?.close(),
      hide: (isHidden) => void (opener.style.display = isHidden ? 'none' : 'flex'),
    });
  }
  draw();
  const setNarrow = (isNarrow: boolean) => {
    narrow = isNarrow;
    draw();
  };
  const unwatch = watchNarrow(root, setNarrow, phone ? NARROW : RAIL);

  return {
    element: root,
    opener: own,
    get isOpen() {
      return open !== undefined;
    },
    show(next) {
      // What is the same stays as it is.
      if (JSON.stringify(next) === JSON.stringify(content)) {
        return;
      }
      content = next;
      draw();
      open?.setContent(list());
    },
    open: openAt,
    close: () => open?.close(),
    destroy() {
      open?.close();
      unwatch();
    },
  };
}

/** A menu button that comes and goes, and that the page can open. */
export interface RowMenu extends Surface {
  /**
   * Shows the button with this content there, and takes it away for null. With `false` only the page opens the list. Returns where
   * something of this button can open.
   */
  show(content: MenuButtonContent | null, place: ControlPlace | false): MenuOpener | undefined;
}

export function menuInRow(
  chart: Pick<ModuleChart, 'addElement' | 'focus'>,
  options: Parameters<typeof menuButton>[0],
): RowMenu {
  let at: ControlPlace | false | undefined;
  let latest: MenuButtonContent | null = null;
  let calls = 0;
  let shown: MenuButton | undefined;
  let takeOff: (() => void) | undefined;
  const openerOf = pageOpener(chart);

  // The page hears of the focus while a button comes or goes, and may want it the other way then: the newest wish counts.
  const hide = () => {
    const [off, gone] = [takeOff, shown];
    takeOff = shown = undefined;
    // First: the chart takes the focus from what goes, and a list that closes would give it to the button.
    off?.();
    gone?.destroy();
  };

  return {
    show(content, place) {
      const call = (calls += 1);
      if (!content || place !== at) {
        hide();
      }
      if (call !== calls) {
        return shown?.opener;
      }
      at = place;
      latest = content;
      // Without a button it is made when the page opens the list.
      if (!content || (!place && !shown)) {
        return;
      }
      if (shown) {
        shown.show(content);
      } else {
        const made = (shown = menuButton(options, content));
        const off = place && chart.addElement(place, made.element);
        if (shown !== made) {
          off && off();
        } else if (off) {
          takeOff = off;
        }
      }
      return place ? shown?.opener : undefined;
    },
    get isOpen() {
      return !!shown?.isOpen;
    },
    open(at) {
      if (latest) {
        shown ??= menuButton(options, latest);
      }
      shown?.open(openerOf(at, shown.opener));
    },
    close: () => shown?.close(),
  };
}
