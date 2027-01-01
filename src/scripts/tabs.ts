import { newKey } from '../new-key.ts';

/** Which tabs of this browser are gone, so that a page can take over what they had not saved. */
export interface Tabs {
  /** The name of this one. */
  readonly tab: string;
  /** From here on this tab counts as there, until `letGo` or the end of the page, whatever ends it. */
  hold(): void;
  letGo(): void;
  /** No other tab does it at the same time. `before` is called first, and then it is asked which tabs are there. */
  oneAtATime<T>(before: () => T, work: (isGone: (tab: string) => boolean, before: T) => void): Promise<void>;
}

/** Over Web Locks. A page without https has none, and there every other tab counts as gone: at worst a text is there twice. */
export function tabsOf(locks: LockManager | undefined): Tabs {
  const tab = newKey();
  const nameOf = (tab: string) => `candlespan/tab/${tab}`;
  let held: AbortController | undefined;
  return {
    tab,
    hold() {
      if (!locks || held) {
        return;
      }
      const { signal } = (held = new AbortController());
      const untilAbort = () =>
        new Promise<void>((resolve) => {
          if (signal.aborted) {
            resolve();
          } else {
            signal.addEventListener('abort', () => resolve());
          }
        });
      // It rejects if we let go before it was granted.
      locks.request(nameOf(tab), { signal }, untilAbort).catch(() => {});
    },
    letGo() {
      held?.abort();
      held = undefined;
    },
    async oneAtATime(before, work) {
      if (!locks) {
        return work(() => true, before());
      }
      await locks.request('candlespan/unsent', async () => {
        const known = before();
        const { held = [], pending = [] } = await locks.query();
        const names = new Set([...held, ...pending].map(({ name }) => name));
        work((each) => !names.has(nameOf(each)), known);
      });
    },
  };
}
