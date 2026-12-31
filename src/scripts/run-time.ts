import type { Clock } from '../clock.ts';

/** Milliseconds between two looks, and the most that one look counts: a laptop that has slept stops nobody. */
const LOOK = 100;
const MOST = 250;

/**
 * Calls `over` once, when `limit` milliseconds that count have passed. Returns how to end it. While the page is hidden a
 * tenth counts: browsers call its timers once a second and later once a minute, and a loop still has to end.
 */
export function countTime(clock: Clock, visible: () => boolean, limit: number, over: () => void): () => void {
  let left = limit;
  let last = clock.now();
  let cancel: () => void;
  const look = () => {
    const now = clock.now();
    left -= Math.min(visible() ? now - last : (now - last) / 10, MOST);
    last = now;
    if (left <= 0) {
      over();
    } else {
      wait();
    }
  };
  // Whole milliseconds: hidden, a look after the time that is left takes a tenth of it off, and would never end.
  const wait = () => void (cancel = clock.after(Math.min(LOOK, Math.ceil(left)), look));
  wait();
  return () => cancel();
}
