import type { DomElement } from './fake-dom.ts';

/** A browser sends the end of a press only to what is still there. */
export const isThere = (element: DomElement): boolean => {
  let last = element;
  while (last.parentNode) {
    last = last.parentNode;
  }
  return last !== element && !element.isHidden;
};

export const WAYS = ['mouse', 'finger', 'second finger', 'space'] as const;
export type Way = (typeof WAYS)[number];

const POINTERS = {
  mouse: { pointerId: 1, pointerType: 'mouse' },
  finger: { pointerId: 2, pointerType: 'touch' },
  'second finger': { pointerId: 3, pointerType: 'touch' },
};
type Values = Record<string, unknown>;

/**
 * A mouse, two fingers and a keyboard that can all be down on a button together, with the events that a browser makes of them.
 * `read` is what stood there as the press began: `saying` hears it as the press is released.
 */
export function hands<Read>(saying: (read: Read, act: () => void) => void, isSafari = false) {
  const held = new Map<Way, { readonly button: DomElement; readonly read: Read }>();
  const click = (button: DomElement, values: Values) => void button.fire('click', values);
  return {
    held,
    /** `values`: such as the time of a press that the page hears of late. */
    down(way: Way, button: DomElement, read: Read, values: Values = {}) {
      held.set(way, { button, read });
      if (way === 'space') {
        button.fire('keydown', { key: ' ', repeat: false, ...values });
      } else {
        button.fire('pointerdown', { ...POINTERS[way], ...values });
      }
    },
    up(way: Way, values: Values = {}) {
      const press = held.get(way);
      held.delete(way);
      // A browser sends the end of a press only to what is still there.
      if (!press || !isThere(press.button)) {
        return;
      }
      const { button, read } = press;
      saying(read, () => {
        if (way === 'space') {
          return void (button.fire('keyup', { key: ' ', ...values }) && click(button, { detail: 0, ...values }));
        }
        button.fire('pointerup', { ...POINTERS[way], ...values });
        // There every tap ends as a click of the mouse.
        click(button, { ...POINTERS[isSafari ? 'mouse' : way], detail: 1, ...values });
      });
    },
    /** Released beside the button. */
    leave: (way: Way) => void held.delete(way),
    /** Enter presses with its beginning, and again and again as long as it is held. */
    enter: (button: DomElement, read: Read, values: Values = {}) =>
      saying(
        read,
        () =>
          button.fire('keydown', { key: 'Enter', repeat: false, ...values }) && click(button, { detail: 0, ...values }),
      ),
    /** A screen reader has no press before its click. */
    speak: (button: DomElement, read: Read, values: Values = {}) =>
      saying(read, () => click(button, { detail: 0, ...values })),
  };
}
