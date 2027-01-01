/** A second tap that comes sooner and this close to the first was meant for what the first one has pressed. */
const DOUBLE_TAP = 300; // ms
/** As long as a double click can take: what has just opened may be about an order. */
const OPENED = 500; // ms
const FINGER = 24; // CSS pixels

/**
 * The first tap of a double tap can remove or open something, and then another button is under the finger, or has the focus.
 * `meant`: a press that begins within 300 ms and 24 px of another button that was just pressed is not meant. `opened`:
 * something has just come there, and nobody has read it, so no press or key that begins within 500 ms is meant, however long it
 * is held. Without `keys` a key is meant: no order is sent there, and who uses the keyboard goes on at once.
 * `began`: as `ownPress` knows it, in ms of the page. Without it the press is one that began with its event.
 */
export function createPressGuard(): {
  meant(event: MouseEvent, began?: number): boolean;
  opened(keys?: boolean): void;
} {
  let pressed = { button: null as HTMLElement | null, name: '', time: -Infinity, x: 0, y: 0 }; // the last press that ran
  let openedAt = -Infinity;
  let keysFrom = -Infinity;
  return {
    // The time of the event: a page that is busy, for example with what the first tap has started, hears of it later.
    meant(event, began = event.timeStamp) {
      const { detail, clientX: x, clientY: y, timeStamp: time } = event;
      const button = event.currentTarget as HTMLElement;
      // The same button can be about something else now.
      const isOther = button !== pressed.button || button.title !== pressed.name;
      const isNear = began - pressed.time < DOUBLE_TAP && Math.hypot(x - pressed.x, y - pressed.y) < FINGER;
      // A key has no detail and no place.
      if (began < (detail ? openedAt + OPENED : keysFrom) || (detail > 0 && isOther && isNear)) {
        return false;
      }
      pressed = { button, name: button.title, time, x, y };
      return true;
    },
    opened(keys = true) {
      openedAt = performance.now();
      if (keys) {
        keysFrom = openedAt + OPENED;
      }
    },
  };
}

const REST = ['mousedown', 'mouseup', 'click', 'auxclick', 'contextmenu'] as const;

/**
 * What the browser still sends for a press that a page has answered itself, until the next one: it would close a box of the page
 * that closes with a click beside it, or press what now is under the finger. A click without a pointer is none of it.
 */
export function endPress(): void {
  const isOver = new AbortController();
  const { signal } = isOver;
  const stop = (event: MouseEvent) => {
    if (event.type === 'click' && event.detail === 0) {
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  for (const type of REST) {
    addEventListener(type, stop, { capture: true, signal });
  }
  addEventListener('pointerdown', () => isOver.abort(), { capture: true, signal });
}
