import { foreignCall } from './foreign-call.ts';
import type { ForeignConfig, ForeignDatafeed } from './foreign-types.ts';

const configs = new WeakMap<ForeignDatafeed, Promise<ForeignConfig | undefined>>();

/** The answer of onReady, which is called once for a datafeed, whatever wraps it: charts, the search or both. */
export function whenReady(feed: ForeignDatafeed, signal: AbortSignal): Promise<ForeignConfig | undefined> {
  return foreignCall(signal, (resolve, reject) => void configOf(feed).then(resolve, reject));
}

function configOf(feed: ForeignDatafeed): Promise<ForeignConfig | undefined> {
  let config = configs.get(feed);
  if (!config) {
    // Shared by all callers, so no caller's signal may abort it.
    config = foreignCall<ForeignConfig | undefined>(new AbortController().signal, (resolve) => feed.onReady(resolve));
    configs.set(feed, config);
    config.catch(() => configs.delete(feed)); // it failed, so the next call tries again
  }
  return config;
}
