import { button, hasTouch } from './button.ts';
import { setText, shielded } from './element.ts';
import { forFingers } from './field.ts';
import { DOWN, icon } from './icons.ts';
import type { ListItem } from './list.ts';
import { openMenu, type OpenMenu } from './menu.ts';
import type { MenuSearch } from './menu-search.ts';
import { overAll } from './over-all.ts';
import { innerCorner } from './popup.ts';
import { setState } from './state.ts';

/** With more options than this the list gets the field to search. */
const MOST_AT_A_GLANCE = 10;

export interface ChoiceContent {
  readonly name: string;
  /** `key` is what is picked. The labels are translated already. */
  readonly options: readonly ListItem[];
  /** For a long list. */
  readonly search?: MenuSearch | undefined;
}

export interface Choice {
  readonly element: HTMLButtonElement;
  value: string;
  show(content: ChoiceContent): void;
  /** Nothing can be picked now, also not in a list that is open. */
  lock(isLocked: boolean): void;
}

/**
 * A field that opens a list to pick one of several. The list lies over everything, so that no form cuts it off, and opens
 * upwards where there is more room. `place` has a `position` and nothing else in it.
 */
export function choice(place: HTMLElement, attributes: Record<string, string>, pick: (value: string) => void): Choice {
  const element = button(
    place,
    { 'aria-haspopup': 'menu', 'aria-expanded': 'false', ...attributes },
    { border: 'input', fill: 'field' },
  );
  Object.assign(element.style, {
    width: '100%',
    minWidth: '0',
    height: hasTouch() ? '36px' : '28px',
    minHeight: '0',
    padding: '0 26px 0 9px',
    justifyContent: 'start',
    borderRadius: innerCorner(),
    fontWeight: '400',
    ...forFingers(),
  });
  const words = shielded(element, 'span', {
    display: 'block',
    minWidth: '0',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    pointerEvents: 'none',
  });
  icon(element, DOWN, { position: 'absolute', right: '8px', top: 'calc(50% - 8px)', pointerEvents: 'none' });

  let content: ChoiceContent = { name: '', options: [] };
  let value = '';
  let open: OpenMenu | undefined;

  const listed = () => {
    const { name, options, search } = content;
    return {
      name,
      search: options.length > MOST_AT_A_GLANCE ? search : undefined,
      items: options.map((each) => ({ ...each, choice: { is: 'one' as const, on: each.key === value } })),
    };
  };
  const draw = () => {
    const now = content.options.find(({ key }) => key === value)?.label ?? '';
    setText(words, now);
    element.setAttribute('aria-label', `${content.name}: ${now}`);
    open?.setContent(listed());
  };

  const openIt = () => {
    const isOver = new AbortController();
    open = openMenu(place, { zIndex: '3', inset: 'auto', margin: '0' }, listed(), {
      pick: (key) => key !== value && pick(key),
      close(hadFocus) {
        open = undefined;
        isOver.abort();
        setState(element, 'aria-expanded', false);
        if (hadFocus) {
          element.focus({ preventScroll: true });
        }
      },
    });
    overAll(open.element, element, () => open?.close(), isOver.signal);
    setState(element, 'aria-expanded', true);
  };

  element.addEventListener('click', () => {
    if (!open) {
      return openIt();
    }
    open.close();
    // In Safari the press has taken it from the list and has given it to nobody.
    element.focus({ preventScroll: true });
  });
  element.addEventListener('keydown', (event) => {
    if (open || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    openIt();
  });

  return {
    element,
    get value() {
      return value;
    },
    set value(next) {
      if (next === value) {
        return;
      }
      value = next;
      draw();
    },
    show(next) {
      if (JSON.stringify(next) === JSON.stringify(content)) {
        return;
      }
      content = next;
      draw();
    },
    lock(isLocked) {
      if (isLocked) {
        open?.close();
      }
      element.disabled = isLocked;
      setState(element, 'aria-disabled', isLocked);
    },
  };
}
