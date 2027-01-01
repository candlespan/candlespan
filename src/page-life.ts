import type { Clock } from './clock.ts';

/**
 * An event of the window: whoever covers the page, such as a dialog, sends it first. Every chart takes back what is dragged
 * in it, such as the price of an order, and the release that follows does nothing.
 */
export const COVERED = 'candlespan-covered';

/** Milliseconds between two looks at the wall clock. */
const LOOK = 1000;
/** After more milliseconds than this without a look nothing has run. */
const ASLEEP = 5000;

/** How code without DOM hears that nobody could see or run it for a while. */
export interface PageLife {
  readonly hidden: boolean;
  /**
   * When it was last known to run, on the clock it was given, if nothing has run for a while after that and the listeners
   * do not know it yet. Otherwise null. Only for who watches, and for who has just left.
   */
  readonly asleepSince: number | null;
  /**
   * Called whenever `hidden` is different, and twice in a row after a sleep that no event told of. `woke` is true when
   * it is seen again and nothing has run for a while meanwhile. Also after some minutes in the background: a browser
   * runs the timers of a hidden page rarely, and from here that looks like a sleep if nobody says `ran`.
   */
  watch(listener: (woke?: boolean) => void): () => void;
}

/** For who also hears from outside, for example from a socket: a browser slows that down less than the timers. */
export interface PageOfStream extends Pick<PageLife, 'watch'> {
  /** Something has come just now, so the page runs. If it was asleep until now, the listeners are called in here. */
  ran(): void;
}

/**
 * Without a document (Node, a worker) it is never hidden. Listens and ticks only while somebody watches.
 *
 * shortcut: a closed lid and a frozen WebView do not always tell the page, so the old state is still there until the next
 * look or report, up to a second after waking. Ask the wall clock in every frame when that is too long.
 */
export function browserPageLife(clock: Clock, wall: () => number = Date.now): PageLife & PageOfStream {
  if (typeof document === 'undefined') {
    return { hidden: false, asleepSince: null, watch: () => () => {}, ran() {} };
  }

  const listeners = new Set<(woke?: boolean) => void>();
  /** What the listeners know. */
  let told = false;
  /** Since they last heard that it is seen, or since they watch. */
  let slept = false;
  /** The wall clock and `clock` at the last look. Only the first one counts a sleep in every browser. */
  let seen = 0;
  let ran = 0;
  let cancel = () => {};

  const tell = (hidden: boolean) => {
    const woke = slept && !hidden;
    told = hidden;
    slept &&= hidden;
    for (const listener of listeners) {
      listener(woke);
    }
  };
  const note = () => {
    seen = wall();
    ran = clock.now();
  };
  const look = (longest: number) => {
    const isAfterSleep = wall() - seen > longest;
    slept ||= isAfterSleep;
    // Who hears of this can still ask since when.
    if (!told && (document.hidden || isAfterSleep)) {
      tell(true);
    }
    note();
    if (told && !document.hidden) {
      tell(false);
    }
  };
  const tick = () => {
    cancel = clock.after(LOOK, tick);
    look(ASLEEP);
  };
  const onChange = () => look(ASLEEP);
  // Out of the cache for pages that one can go back to. When an event has told of it, that was a look just now.
  const onShow = ({ persisted }: PageTransitionEvent) => {
    if (persisted) {
      look(LOOK);
    }
  };

  return {
    get hidden() {
      return told || document.hidden;
    },
    get asleepSince() {
      return wall() - seen > ASLEEP ? ran : null;
    },
    watch(listener) {
      if (!listeners.size) {
        told = document.hidden;
        note();
        cancel = clock.after(LOOK, tick);
        document.addEventListener('visibilitychange', onChange);
        window.addEventListener('pageshow', onShow);
      }
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (listeners.size) {
          return;
        }
        told = slept = false;
        cancel();
        document.removeEventListener('visibilitychange', onChange);
        window.removeEventListener('pageshow', onShow);
      };
    },
    ran() {
      if (listeners.size) {
        look(ASLEEP);
      }
    },
  };
}
