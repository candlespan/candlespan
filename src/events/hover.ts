import { setText, shielded } from '../controls/element.ts';
import { popup } from '../controls/popup.ts';
import type { ModuleChart } from '../module-types.ts';
import type { Drawn } from './paint.ts';

/** To the edges of the pane, and to the sign. */
const EDGE = 6;
const BESIDE = 8;
const WIDEST = 280;

export interface SignHover {
  /** The chart has looked what is under the mouse. */
  at(drawn: Drawn | null): void;
  end(): void;
}

export interface HoverParts {
  readonly chart: Pick<ModuleChart, 'main' | 'redraw'>;
  /** Of the frame that was drawn last. */
  drawn(): readonly Drawn[];
  /** The first one is the title. */
  lines(drawn: Drawn): readonly string[];
}

/** A few words beside the sign under the mouse. A finger gets the same with a tap, and a keyboard in the list. */
export function signHover({ chart, drawn, lines }: HoverParts): SignHover {
  // Every press goes through it to the chart.
  const look = {
    position: 'relative',
    width: 'max-content',
    padding: '7px 11px',
    fontSize: '12px',
    lineHeight: '17px',
    pointerEvents: 'none',
    overflowWrap: 'anywhere',
  };
  const element = popup(null, look, { 'data-part': 'event-label', 'aria-hidden': 'true' });
  const rows: HTMLElement[] = [];
  const listening = new AbortController();
  let current: Drawn | null = null;
  let [isPressed, isSeen] = [false, false];

  const set = (next: Drawn | null) => {
    if (next?.sign === current?.sign) {
      return;
    }
    current = next;
    const words = next ? lines(next) : [];
    words.forEach((line, i) => {
      const row = (rows[i] ??= shielded(element, 'div', {
        display: 'block',
        ...(i ? { color: 'var(--candlespan-muted-foreground)' } : { fontWeight: '600' }),
      }));
      setText(row, line);
    });
    rows.forEach((row, i) => void (row.style.display = i < words.length ? 'block' : 'none'));
    chart.redraw();
  };

  const options = { capture: true, passive: true, signal: listening.signal };
  // On the window, before the chart: so it also ends where the chart hears of no pointer any more, such as on a button over it.
  addEventListener(
    'pointermove',
    ({ buttons }) => {
      isPressed = buttons !== 0;
      if (!current) {
        return;
      }
      isSeen = false;
      setTimeout(() => isSeen || set(null));
    },
    options,
  );
  addEventListener(
    'pointerdown',
    () => {
      isPressed = true;
      set(null);
    },
    options,
  );
  addEventListener('pointerup', () => void (isPressed = false), options);
  addEventListener('pointerout', ({ relatedTarget }) => relatedTarget ?? set(null), options);
  addEventListener('blur', () => set(null), options);

  chart.main.addElement(element, ({ width, height }) => {
    if (!current) {
      return null;
    }
    const { sign } = current;
    // The same one at the same place. With a view that has moved, the mouse is on something else.
    const now = drawn().find(
      (each) =>
        each.sign.first.event === sign.first.event && Math.hypot(each.sign.x - sign.x, each.sign.y - sign.y) < 1,
    );
    if (!now || now.sign.counts.total !== sign.counts.total) {
      current = null;
      return null;
    }
    element.style.maxWidth = `${Math.min(WIDEST, width - 2 * EDGE)}px`;
    const { offsetWidth, offsetHeight } = element;
    const beside = now.halfWidth + BESIDE;
    const isRight = sign.x + beside + offsetWidth <= width - EDGE;
    return {
      x: isRight ? sign.x + beside : Math.max(EDGE, sign.x - beside - offsetWidth),
      y: Math.max(EDGE, Math.min(sign.y - offsetHeight / 2, height - EDGE - offsetHeight)),
    };
  });
  return {
    at(next) {
      isSeen = true;
      if (!isPressed) {
        set(next);
      }
    },
    end: () => listening.abort(),
  };
}
