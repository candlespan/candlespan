import type { PageHere } from '../layouts/types.ts';

const IN_USE =
  'input:not([type=checkbox], [type=radio], [type=button], [type=submit]), select, textarea, [contenteditable], [role=menu], [role=listbox], [role=dialog]';

/** Whether a field or a list has the focus. shortcut: in a closed shadow root nobody sees it, let the chart tell it if a page has one. */
function isInUse(): boolean {
  let active = document.activeElement;
  while (active?.shadowRoot?.activeElement) {
    active = active.shadowRoot.activeElement;
  }
  return !!active?.closest(IN_USE);
}

/** For all of this page. Touches it only after `watch`. */
export function pageHere(): PageHere {
  const pressed = new Set<number>();
  let waiting: (() => void) | undefined;
  const look = () => {
    if (!waiting || pressed.size || isInUse()) {
      return;
    }
    const run = waiting;
    waiting = undefined;
    run();
  };
  // After the event the focus is at its new place, and what was dragged has let go.
  const after = () => void (waiting && setTimeout(look));
  return {
    watch(seen) {
      const down = ({ pointerId, isPrimary }: PointerEvent) => {
        // A release that was lost would keep it waiting for ever.
        if (isPrimary) {
          pressed.clear();
        }
        pressed.add(pointerId);
      };
      const up = ({ pointerId }: PointerEvent) => {
        pressed.delete(pointerId);
        after();
      };
      const end = new AbortController();
      const how = { capture: true, signal: end.signal };
      window.addEventListener('pointerdown', down, how);
      window.addEventListener('pointerup', up, how);
      window.addEventListener('pointercancel', up, how);
      window.addEventListener('focusin', after, how);
      window.addEventListener('focusout', after, how);
      window.addEventListener('pagehide', () => seen(false), how);
      document.addEventListener('visibilitychange', () => seen(!document.hidden), how);
      return () => {
        waiting = undefined;
        end.abort();
      };
    },
    whenFree(run) {
      waiting = run;
      look();
    },
  };
}
