import { hasTouch, iconButton, nameButton } from '../controls/button.ts';
import { focusedIn, setText, shielded } from '../controls/element.ts';
import { CROSS } from '../controls/icons.ts';
import { isOfInputMethod } from '../controls/input-method.ts';
import { fadeIn, popup } from '../controls/popup.ts';
import type { ModuleChart } from '../module-types.ts';

const WIDTH = 288;
const GAP = 8;
/** So much stays free below the legend for the bar of the selected drawing. */
const BAR = 52;
/** Lower than this the panel goes up over the legend. */
const LOW = 160;

export interface Panel {
  /** For what opens over the panel, with a `position`. */
  readonly root: HTMLElement;
  /** Below the title. */
  readonly body: HTMLElement;
  setTitle(title: string): void;
  close(): void;
  /** To the first field, or on a touch screen, where that would open the keyboard, to the panel. */
  focus(first?: HTMLElement): void;
}

/** A dialog in the plot, so the chart can be used beside it. `closed` comes once. The focus goes to the chart then. */
export function openPanel(
  { main, text }: Pick<ModuleChart, 'main' | 'text'>,
  part: string,
  title: string,
  closed: (hadFocus: boolean) => void,
  widest = WIDTH,
): Panel {
  // `data-scrolls`: a press or the wheel in it is none on the chart.
  const root = shielded(
    null,
    'div',
    { display: 'block', position: 'relative', zIndex: '1' },
    { 'data-scrolls': '', 'data-part': part },
  );
  root.addEventListener('wheel', (event) => event.stopPropagation());
  const id = `candlespan-${Math.random().toString(36).slice(2)}`;
  const dialog = popup(
    root,
    { position: 'relative', scrollPadding: '40px 0' },
    { role: 'dialog', 'aria-labelledby': id, tabindex: '-1' },
  );
  const height = hasTouch() ? '44px' : '36px';
  const heading = shielded(
    dialog,
    'div',
    {
      display: 'flex',
      alignItems: 'center',
      flex: 'none',
      minHeight: height,
      padding: '6px 48px 2px 14px',
      fontWeight: '600',
      overflowWrap: 'anywhere',
    },
    { id },
  );
  const setTitle = (title: string) => setText(heading, title);
  setTitle(title);
  const body = shielded(dialog, 'div', { display: 'block', flex: 'none' });
  // At the end for the Tab key, which should begin with the fields.
  const cross = iconButton(dialog, CROSS);
  nameButton(cross, text('Close'));
  Object.assign(cross.style, { position: 'absolute', top: '8px', right: '8px' });

  let isOpen = true;
  const close = () => {
    if (!isOpen) {
      return;
    }
    isOpen = false;
    const hadFocus = root.contains(focusedIn(root));
    takeOff();
    closed(hadFocus);
  };
  cross.addEventListener('click', close);
  dialog.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || isOfInputMethod(event)) {
      return;
    }
    // Not for the page: the same Escape could close the dialog that the chart is in.
    event.preventDefault();
    event.stopPropagation();
    close();
  });
  const takeOff = main.addElement(root, ({ width, height, legendHeight }) => {
    const wanted = legendHeight + GAP + BAR;
    const y = height - wanted - GAP < LOW ? GAP : wanted;
    root.style.width = `${Math.min(widest, width - 2 * GAP)}px`;
    dialog.style.maxHeight = `${Math.max(0, height - y - GAP)}px`;
    return { x: GAP, y };
  });
  fadeIn(dialog);
  return {
    root,
    body,
    setTitle,
    close,
    focus(first) {
      const target = first && !hasTouch() ? first : dialog;
      // The chart gives it a place with the next frame, and what is hidden takes no focus. But somebody can type before that.
      root.style.visibility = 'visible';
      if (!root.contains(focusedIn(root))) {
        target.focus({ preventScroll: true });
      }
      requestAnimationFrame(() => {
        root.style.visibility = 'inherit';
        const focused = focusedIn(root);
        // A button that was hidden a moment ago can still have it, and loses it after this frame.
        const isInside = focused && root.contains(focused) && focused.getClientRects().length > 0;
        if (isOpen && !isInside) {
          target.focus({ preventScroll: true });
        }
      });
    },
  };
}
