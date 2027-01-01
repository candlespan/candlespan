import { hasTouch, iconButton, nameButton } from './button.ts';
import { shielded } from './element.ts';
import { PLUS } from './icons.ts';
import { openMenu, type MenuItem, type OpenMenu } from './menu.ts';
import { setState } from './state.ts';
import type { Frame, ModuleChart } from '../module-types.ts';

export type PlusItem = Pick<MenuItem, 'key' | 'label' | 'icon' | 'line'> & { run(): void };

export interface PlusParts {
  /** The name of the button, translated, and of its `data-part`. */
  readonly name: string;
  readonly part: string;
  /** Whether anything can be done there. */
  has(value: number): boolean;
  /** The price on a step that is the nearest one, and what can be done there. */
  at(value: number): { readonly price: number; readonly text: string; readonly items: readonly PlusItem[] };
}

const MENU = 196;

/** The plus where the crosshair meets the prices. All of its menu is about that one price. */
export function plusAtCrosshair(
  chart: Pick<ModuleChart, 'main' | 'focus'>,
  parts: PlusParts,
): { close(): void; remove(): void } {
  const size = hasTouch() ? 44 : 26;
  const element = shielded(
    null,
    'div',
    { display: 'block', position: 'relative', width: `${size}px`, height: `${size}px` },
    { 'data-part': parts.part },
  );
  const plus = iconButton(element, PLUS, '', 24);
  Object.assign(plus.style, {
    width: '100%',
    height: '100%',
    color: 'var(--candlespan-text)',
    background: 'var(--candlespan-popover)',
    borderColor: 'var(--candlespan-border)',
    borderRadius: hasTouch() ? '12px' : '8px',
  });
  plus.setAttribute('aria-haspopup', 'menu');
  /** What the plus stands for in the last picture, and what its menu is about until it closes. */
  let now: number | null = null;
  let held: { readonly value: number; readonly above: number; readonly below: number; readonly menu: OpenMenu } | null =
    null;
  let drawn!: Frame; // the last picture
  let isLow = false;

  const place = (frame: Frame, crosshair: { readonly y: number; readonly value: number } | null) => {
    const value = held?.value ?? crosshair?.value ?? null;
    now = value;
    drawn = frame;
    if (value === null || (!held && !parts.has(value))) {
      return null;
    }
    const y = frame.y(value);
    isLow = y > frame.height / 2;
    if (held) {
      // The scale can change while the chart is moved. The nearest step can be a little outside from the start.
      const { above, below, menu } = held;
      // Also without a place, as a price below 0 on a logarithm.
      const isGone = !(-y <= above && y - frame.height <= below);
      // Not in the frame itself: closing runs code of the page.
      if (isGone) {
        queueMicrotask(() => held?.menu === menu && menu.close());
      }
    }
    return { x: frame.width - size - 4, y: y - size / 2 };
  };
  // The chart would take the press for one on the plot.
  for (const type of ['pointerdown', 'mousedown', 'touchstart', 'click'] as const) {
    element.addEventListener(type, (event) => event.stopPropagation());
  }
  plus.addEventListener('click', () => {
    if (held) {
      return held.menu.close();
    }
    if (now === null) {
      return;
    }
    const { price, text, items } = parts.at(now);
    if (!items.length) {
      return;
    }
    const menu = openMenu(
      element,
      { right: '0', width: `${MENU}px`, [isLow ? 'bottom' : 'top']: `${size + 4}px`, zIndex: '2' },
      {
        name: text,
        items: items.map(({ label, icon, line }, i) => ({
          key: String(i),
          label,
          icon,
          line,
          ...(i === 0 && { heading: text }),
        })),
      },
      {
        pick: (key) => items[Number(key)]!.run(),
        close(hadFocus) {
          held = null;
          setState(plus, 'aria-expanded', false);
          if (hadFocus) {
            chart.focus();
          }
        },
      },
    );
    const y = drawn.y(price);
    held = { value: price, above: Math.max(0, -y), below: Math.max(0, y - drawn.height), menu };
    setState(plus, 'aria-expanded', true);
  });
  const removeElement = chart.main.addElement(element, place);
  nameButton(plus, parts.name);
  return {
    close: () => held?.menu.close(),
    remove() {
      held?.menu.close();
      removeElement();
    },
  };
}
