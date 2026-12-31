import type { ModuleChart } from '../module-types.ts';
import { focusedIn, shielded } from './element.ts';
import { leaveAll, standsAt } from './leave.ts';
import type { MenuOpener } from './menu-button.ts';
import { isElement } from './place.ts';
import { GAP } from './popup.ts';

/** A panel of a module, which has its own place beside the chart, and that your page can open too. */
export interface Panel {
  readonly isOpen: boolean;
  /** Opens it at its `place`. The focus goes back to what had it, or to `at`: the button of your page that was pressed. */
  open(at?: HTMLElement): void;
  close(): void;
}

/** A list or a dialog of a module that your page can open too. */
export interface Surface {
  readonly isOpen: boolean;
  /**
   * Opens it at `at`, an element of your page such as the button that was pressed. Without it at the button of the module, and in the upper
   * left corner of the chart where that is not to be seen. The focus goes back to what had it. Does nothing where a trader has nothing to choose.
   */
  open(at?: HTMLElement): void;
  close(): void;
}

/** What has the focus in the page, also in a shadow root. Null: nothing that could get it back. */
function focused(): HTMLElement | null {
  let found = document.activeElement;
  while (found?.shadowRoot?.activeElement) {
    found = found.shadowRoot.activeElement;
  }
  return found === document.body ? null : (found as HTMLElement | null);
}

/** Gives the focus back to what has it now, or to `at`, and else to the chart. */
export function focusLater(chart: Pick<ModuleChart, 'focus'>, at?: HTMLElement): () => void {
  const had = focused();
  return () => {
    // Safari gives the focus to no button that is pressed.
    const to = had?.isConnected ? had : at;
    to?.focus({ preventScroll: true });
    if (!to || focusedIn(to) !== to) {
      chart.focus();
    }
  };
}

/** For all that the page opens, before it does: closes what is open, as a press would. Returns what gives the focus back. */
export function beforeOpen(chart: Pick<ModuleChart, 'focus'>, at?: HTMLElement): () => void {
  if (at !== undefined && !isElement(at)) {
    throw new TypeError(`"open" takes an element of the page, got ${typeof at}`);
  }
  const back = focusLater(chart, at);
  leaveAll();
  return back;
}

/**
 * Where something opens that the page asks for. `own` is the button of the module. One for each module, and nothing of it is in the page
 * before the first use.
 */
export function pageOpener(
  chart: Pick<ModuleChart, 'addElement' | 'focus'>,
): (at?: HTMLElement, own?: MenuOpener) => MenuOpener {
  let host: HTMLElement | undefined;
  let following = new AbortController();

  /** Lies over `at` and above everything, so that no box of the page cuts off what opens in it. */
  const over = (own: HTMLElement, at: HTMLElement) => {
    const follow = () => {
      if (!own.childElementCount) {
        return following.abort();
      }
      cover();
    };
    const cover = () => {
      const { left, top, width, height } = at.getBoundingClientRect();
      Object.assign(own.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
    };
    Object.assign(own.style, { position: 'fixed', gridArea: 'auto', overflow: 'visible' });
    cover();
    if ('showPopover' in own) {
      own.popover = 'manual';
      own.showPopover();
    }
    for (const type of ['scroll', 'resize']) {
      addEventListener(type, follow, { capture: true, passive: true, signal: following.signal });
    }
  };

  return (at, own) => {
    const back = beforeOpen(chart, at);
    if (!at && own?.host.offsetWidth) {
      return { ...own, focus: back };
    }
    following.abort();
    following = new AbortController();
    if (!host) {
      chart.addElement(
        'over',
        (host = shielded(
          null,
          'div',
          { display: 'block', pointerEvents: 'none', zIndex: '3' },
          { 'data-part': 'opened-by-page' },
        )),
      );
    }
    // Again, so that it lies above what has come since.
    if (host.popover) {
      host.popover = null;
    }
    if (at) {
      standsAt.set(host, at);
      over(host, at);
      return { host, focus: back, place: (width) => beside(at, width) };
    }
    standsAt.delete(host);
    Object.assign(host.style, {
      position: 'relative',
      gridArea: 'chart',
      left: '',
      top: '',
      width: 'auto',
      height: 'auto',
    });
    const most = `calc(100% - ${2 * GAP}px)`;
    return {
      host,
      focus: back,
      place: (width) => ({
        position: 'absolute',
        top: `${GAP}px`,
        left: `${GAP}px`,
        width: `${width}px`,
        maxWidth: most,
        maxHeight: most,
        pointerEvents: 'auto',
      }),
    };
  };
}

/** Below `at`, or above it where there is more room, and inside of the window. */
function beside(at: HTMLElement, wanted: number): Partial<CSSStyleDeclaration> {
  const { left, top, bottom } = at.getBoundingClientRect();
  const width = Math.min(wanted, innerWidth - 2 * GAP);
  const [above, below] = [top - 4 - GAP, innerHeight - bottom - 4 - GAP];
  const isBelow = below >= Math.min(above, 360);
  return {
    position: 'absolute',
    width: `${width}px`,
    maxWidth: 'none',
    maxHeight: `${isBelow ? below : above}px`,
    pointerEvents: 'auto',
    left: `${Math.max(GAP, Math.min(left, innerWidth - GAP - width)) - left}px`,
    ...(isBelow ? { top: 'calc(100% + 4px)', bottom: 'auto' } : { top: 'auto', bottom: 'calc(100% + 4px)' }),
  };
}
