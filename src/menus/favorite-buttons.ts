import { button, BUTTON_HEIGHT } from '../controls/button.ts';
import { focusedIn, setText, shielded } from '../controls/element.ts';
import { setState } from '../controls/state.ts';

export interface FavoriteButton {
  readonly key: string;
  readonly label: string;
  readonly title: string; // under the mouse
  readonly pressed: boolean;
  readonly pale: boolean;
  /** A press does nothing. It is pale, and can still have the focus. */
  readonly off: boolean;
}

/** Buttons in a capsule, of which one is pressed. `leave` hears that the one with the focus goes. */
export function favoriteButtons(on: { pick(key: string): void; leave(): void }): {
  readonly element: HTMLElement;
  show(name: string, buttons: readonly FavoriteButton[]): void;
} {
  const element = shielded(null, 'div', { display: 'none', flex: 'none' }, { role: 'group' });
  let shown: readonly FavoriteButton[] = [];
  let elements: readonly HTMLButtonElement[] = [];

  const create = (at: number) => {
    const created = button(null, {}, { color: 'muted-foreground' });
    Object.assign(created.style, { minWidth: BUTTON_HEIGHT, padding: '0 10px' });
    created.addEventListener('click', () => shown[at]!.off || on.pick(shown[at]!.key));
    return created;
  };

  return {
    element,
    show(name, buttons) {
      element.setAttribute('aria-label', name);
      const isNew = buttons.map(({ key }) => key).join() !== shown.map(({ key }) => key).join();
      shown = buttons;
      if (isNew) {
        if (element.contains(focusedIn(element))) {
          on.leave();
        }
        elements = buttons.map((_, at) => create(at));
        element.replaceChildren(...elements);
        element.style.display = buttons.length ? 'flex' : 'none';
      }
      buttons.forEach(({ label, title, pressed, pale, off }, i) => {
        const each = elements[i]!;
        setText(each, label);
        each.title = title;
        each.style.cursor = off ? 'default' : 'pointer';
        // What is off is pale by its state already.
        each.style.filter = pale && !off ? 'opacity(0.5)' : '';
        // Bold without being wider, or the others would move.
        each.style.webkitTextStroke = pressed ? '0.35px' : '';
        setState(each, 'aria-pressed', pressed);
        setState(each, 'aria-disabled', off);
      });
    },
  };
}
