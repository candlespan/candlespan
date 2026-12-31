import type { Point } from '../menu-rules.ts';
import { inChart, inWindow } from './place.ts';

/** Where the menu of the browser is the better one, and what has a menu or a list of its own. */
const FIELDS =
  'input, select, textarea, a[href], [contenteditable], [data-scrolls], dialog, [role=dialog], [role=menu]';

export interface Triggers {
  /** A key of the chart itself asks right now, so nothing lies under a pointer. */
  readonly isKey: boolean;
  end(): void;
}

/**
 * The menu key and Shift+F10, which not every system turns into an event, and a right click on a button that stands in the chart. Everything
 * else is heard by the chart. `ask` is a right click there, and says whether something has opened.
 */
export function watchTriggers(
  root: HTMLElement,
  ask: (point: Point) => boolean,
  crosshair: () => Point | null,
): Triggers {
  const life = new AbortController();
  const { signal } = life;
  let isKey = false;
  const partOf = (event: Event) => event.composedPath()[0] as HTMLElement;

  root.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'ContextMenu' && !(event.key === 'F10' && event.shiftKey)) {
        return;
      }
      const target = partOf(event);
      if (target !== root && target.closest(FIELDS)) {
        return;
      }
      // Or some browsers would open their own when the key goes up.
      event.preventDefault();
      const { left, top, width, height } = target.getBoundingClientRect();
      const own = target === root && crosshair();
      const at = own ? inWindow(root, own) : { clientX: left + width / 2, clientY: top + height / 2 };
      isKey = target === root;
      try {
        // As a mouse sends it, so everybody who listens for one hears of it.
        target.dispatchEvent(
          new MouseEvent('contextmenu', { ...at, button: 2, bubbles: true, cancelable: true, composed: true }),
        );
      } finally {
        isKey = false;
      }
    },
    { signal },
  );

  // After whoever listens on the button itself.
  root.addEventListener(
    'contextmenu',
    (event) => {
      const button = partOf(event).closest?.('button');
      if (event.defaultPrevented || !button || button.closest(FIELDS) || !(event.button === 2 || event.ctrlKey)) {
        return;
      }
      if (ask(inChart(root, event))) {
        event.preventDefault();
      }
    },
    { signal },
  );

  return {
    get isKey() {
      return isKey;
    },
    end: () => life.abort(),
  };
}
