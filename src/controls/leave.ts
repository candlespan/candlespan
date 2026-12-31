/** Not while the trader is in another program, or takes a picture of the screen. A page of another site around us does not say: then yes. */
function windowHasFocus(): boolean {
  try {
    return top!.document.hasFocus();
  } catch {
    return true;
  }
}

/** For a host that lies over an element of the page: a press on that is for the page, which can close it then. */
export const standsAt = /* @__PURE__ */ new WeakMap<HTMLElement, HTMLElement>();

const open = /* @__PURE__ */ new Set<() => void>();

/** For what stays with a press beside it, but not when code opens something else. Returns its end. */
export function leavesWithOthers(close: () => void): () => void {
  open.add(close);
  return () => void open.delete(close);
}

/** As a press beside all of them. For code that opens another one: nobody has pressed anything then. */
export const leaveAll = (): void => [...open].forEach((close) => close());

/** Calls `close` for a press outside of all `hosts`, or outside of the frame that they are in. Returns its end. */
export function onLeave(hosts: readonly HTMLElement[], close: () => void): () => void {
  /** By what is at its place and not by the path of the event, which ends at a closed shadow root. */
  const press = ({ clientX, clientY }: PointerEvent) => {
    const isInside = (host: HTMLElement) =>
      host.contains((host.getRootNode() as Document | ShadowRoot).elementFromPoint(clientX, clientY));
    // One that is gone: the page has taken it away and has told nobody.
    if (
      !hosts[0]!.isConnected ||
      !hosts.some((host) => isInside(host) || (standsAt.has(host) && isInside(standsAt.get(host)!)))
    ) {
      close();
    }
  };
  /** In a frame it is all that is heard of a press on the page around it, and then the focus has to stay out there. */
  const blur = () => {
    // The browser says only after this where the focus is.
    setTimeout(() => {
      if (self !== top) {
        return void (windowHasFocus() && close());
      }
      // A press into a frame of the page or of ours.
      const active = (hosts[0]!.getRootNode() as Document | ShadowRoot).activeElement;
      if (active?.tagName === 'IFRAME' && !hosts.some((host) => host.contains(active))) {
        close();
      }
    });
  };
  addEventListener('pointerdown', press, true);
  addEventListener('blur', blur);
  const forget = leavesWithOthers(close);
  return () => {
    forget();
    removeEventListener('pointerdown', press, true);
    removeEventListener('blur', blur);
  };
}
