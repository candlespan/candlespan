import type { Datafeed, LiveHandlers, LiveRequest } from '../types.ts';

/**
 * Subscribes, and returns what ends it, which never throws. The handlers hear nothing after `signal` is aborted, and
 * nothing from a call that has failed: that one throws here, but may have kept them.
 */
export function openSubscription(
  datafeed: Datafeed,
  request: LiveRequest,
  handlers: LiveHandlers,
  signal: AbortSignal,
): () => void {
  let threw = false;
  const ignored = () => threw || signal.aborted;
  try {
    const unsubscribe = datafeed.subscribeBars(request, {
      onBar(bar) {
        if (!ignored()) {
          handlers.onBar(bar);
        }
      },
      onDisconnect() {
        if (!ignored()) {
          handlers.onDisconnect();
        }
      },
      onReconnect() {
        if (!ignored()) {
          handlers.onReconnect();
        }
      },
    });
    if (typeof unsubscribe !== 'function') {
      throw new TypeError('subscribeBars has to return a function that ends the subscription, and not a promise');
    }
    return () => {
      try {
        unsubscribe();
      } catch (error) {
        console.warn('candlespan: unsubscribe failed', error);
      }
    };
  } catch (cause) {
    threw = true;
    throw cause;
  }
}
