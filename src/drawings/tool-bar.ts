import { button, hasTouch, nameButton } from '../controls/button.ts';
import { arrange, focusedIn, shielded } from '../controls/element.ts';
import { icon, LEFT } from '../controls/icons.ts';
import { setState } from '../controls/state.ts';

const RIGHT = 'M9.5 6l6 6-6 6';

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
  press(): void;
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
}

/** One stop for Tab, with the arrows inside. */
export function createToolBar(): ToolBar {
  const size = hasTouch() ? '44px' : '34px';
  const column = { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px' };
  const element = shielded(
    null,
    'div',
    { ...column, height: '100%' },
    { role: 'toolbar', 'aria-orientation': 'vertical', 'data-part': 'drawing-tools' },
  );
  const upper = shielded(null, 'div', {
    ...column,
    flex: '0 1 auto',
    minHeight: '0',
    overflow: 'hidden auto',
    scrollbarWidth: 'thin',
  });
  // On a low chart some of them are below: then the last ones fade.
  const fade = () => {
    const hasMore = upper.scrollTop + upper.clientHeight < upper.scrollHeight - 1;
    upper.style.maskImage = hasMore ? 'linear-gradient(#000 calc(100% - 28px), transparent)' : '';
  };
  upper.addEventListener('scroll', fade);
  new ResizeObserver(fade).observe(upper);
  const lower = shielded(null, 'div', { ...column, flex: 'none', margin: 'auto 0 0' });
  const made = new Map<string, { readonly element: HTMLButtonElement; item: BarItem; drawn?: string | undefined }>();
  const lines: HTMLElement[] = [];
  let current = ''; // the one that Tab reaches

  const buttons = () => [...element.querySelectorAll<HTMLButtonElement>('button')];
  const reach = (key: string) => {
    current = key;
    for (const [each, { element }] of made) element.tabIndex = each === key ? 0 : -1;
  };

  const draw = (item: BarItem) => {
    let own = made.get(item.key);
    if (!own) {
      const created = button(null, {}, { color: 'muted-foreground' });
      const entry = { element: created, item };
      created.addEventListener('click', () => entry.item.disabled || entry.item.press());
      created.addEventListener('focus', () => reach(item.key));
      made.set(item.key, (own = entry));
    }
    own.item = item;
    const drawn = item.icon ?? [...item.label][0] ?? '';
    if (own.drawn !== drawn) {
      own.drawn = drawn;
      own.element.replaceChildren();
      if (item.icon) icon(own.element, item.icon, { pointerEvents: 'none' }, item.box ?? 24);
      else own.element.textContent = drawn;
    }
    nameButton(own.element, item.label);
    if (item.pressed === undefined) own.element.removeAttribute('aria-pressed');
    else setState(own.element, 'aria-pressed', item.pressed);
    setState(own.element, 'aria-disabled', item.disabled === true);
    return own.element;
  };

  const line = (i: number) =>
    (lines[i] ??= shielded(
      null,
      'div',
      {
        display: 'block',
        flex: 'none',
        width: '20px',
        margin: '4px 0',
        borderTop: '1px solid var(--candlespan-border)',
      },
      { role: 'separator' },
    ));

  element.addEventListener('keydown', (event) => {
    const all = buttons();
    const at = all.indexOf(focusedIn(element) as HTMLButtonElement);
    const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: -1 }[event.key];
    if (at < 0 || next === undefined || event.ctrlKey || event.metaKey || event.altKey) return;
    all.at(next % all.length)!.focus();
    // Not for the chart or the page, which would scroll.
    event.preventDefault();
    event.stopPropagation();
  });

  return {
    element,
    show(name, groups, { isFolded, label, press }) {
      element.setAttribute('aria-label', name);
      const hadFocus = element.contains(focusedIn(element));
      const fold = draw({ key: 'fold', label, icon: isFolded ? RIGHT : LEFT, press });
      const shape = { padding: '0', minHeight: size, height: size, width: size };
      // Folded it is a narrow strip, and all of it is the button.
      Object.assign(
        fold.style,
        isFolded ? { ...shape, width: '16px', height: '100%', borderRadius: '0' } : { ...shape, borderRadius: size },
      );
      element.style.padding = isFolded ? '0' : '6px 5px';
      if (isFolded) arrange(element, [fold]);
      else {
        const drawn = groups.map((group) =>
          group.map((item) => {
            const each = draw(item);
            Object.assign(each.style, shape, { borderRadius: size });
            return each;
          }),
        );
        const last = drawn.pop() ?? [];
        arrange(
          upper,
          drawn.filter(({ length }) => length).flatMap((group, i) => (i ? [line(i), ...group] : group)),
        );
        arrange(lower, [...last, fold]);
        arrange(element, [upper, lower]);
        fade();
      }
      const shown = buttons();
      if (!shown.some((each) => each === made.get(current)?.element))
        reach([...made].find(([, own]) => own.element === shown[0])![0]);
      else reach(current);
      if (hadFocus && !element.contains(focusedIn(element))) fold.focus({ preventScroll: true });
    },
  };
}
