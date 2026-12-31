import type { Clock } from '../../src/clock.ts';
import { applyLayouts } from '../../src/layouts/rules.ts';
import { Layouts } from '../../src/layouts/store.ts';
import type {
  ChartWithLayouts,
  EarlierLayout,
  LayoutChange,
  LayoutRow,
  LayoutsHere,
  LayoutStorage,
  TextsHere,
} from '../../src/layouts/types.ts';
import type { SavedChart } from '../../src/module-apis.ts';
import type { ChartState, Interval } from '../../src/types.ts';
import { FakeClock } from './fake-clock.ts';

/** The storage of a made-up browser. `tab()` is another tab of it, with a storage of its own beside the shared one. */
export function browserHere(before?: LayoutsHere['before']) {
  const [all, last] = [new Map<string, string>(), new Map<string, string>()];
  const tabs = new Set<() => void>();
  /** `room`: characters of names and texts. As in a real browser a text that is not longer than the one before is taken in any case. */
  const on = { isFull: false, room: Infinity };
  const used = () => [...all].reduce((sum, [name, text]) => sum + name.length + text.length, 0);
  const isTaken = (name: string, text: string | null) => {
    const before = all.get(name)?.length ?? -name.length;
    const more = (text?.length ?? 0) - before;
    return more <= 0 || used() + more <= on.room;
  };
  const put = (map: Map<string, string>, name: string, text: string | null) =>
    void (text === null ? map.delete(name) : map.set(name, text));
  const tab = (): LayoutsHere => {
    const own = new Map<string, string>();
    let hears = () => {};
    const texts: TextsHere = {
      read: (name) => own.get(name) ?? last.get(name) ?? null,
      write(name, text) {
        for (const map of [own, last]) {
          put(map, name, text);
        }
      },
    };
    return {
      all: {
        names: () => [...all.keys()],
        read: (name) => all.get(name) ?? null,
        write(name, text) {
          if (on.isFull || !isTaken(name, text)) {
            throw new DOMException('full', 'QuotaExceededError');
          }
          put(all, name, text);
          for (const each of tabs) {
            if (each !== hears) {
              each();
            }
          }
        },
        watch(changed) {
          hears = changed;
          tabs.add(hears);
          return () => void tabs.delete(hears);
        },
      },
      tab: texts,
      before,
    };
  };
  return { all, on, tab };
}

/** A page with charts that keep what they are given, as those of ours do. */
export function pageOf(here: LayoutsHere, clock = { now: 0 }, storage?: LayoutStorage, timers?: Clock) {
  const errors: unknown[] = [];
  const store = new Layouts(
    here,
    (error) => {
      if (!storage) {
        throw error;
      }
      errors.push(error);
    },
    () => clock.now,
    storage,
    timers,
  );
  const chart = (name: string, symbol = 'ACME', interval: Interval = '1h', shares = true) => {
    const at = { symbol, interval, ...store.last(name) };
    const own = { saved: {} as SavedChart, shares, shown: 0 };
    const to: ChartWithLayouts = {
      state: () => ({ ...at }) as ChartState,
      settings: () => own.saved,
      sharesSymbol: () => own.shares,
      show(saved) {
        own.saved = saved;
        own.shown++;
      },
      go(place) {
        Object.assign(at, place);
        joined.moved(to.state());
      },
      hold: (run) => run(),
    };
    const joined = store.join(name, to);
    own.saved = joined.saved;
    return {
      at,
      own,
      go: to.go,
      leave: joined.leave,
      /** As a trader does it in a form. */
      set(changes: SavedChart) {
        const before = own.saved;
        own.saved = {
          layout: { ...before.layout, ...changes.layout },
          person: { ...before.person, ...changes.person },
        };
        joined.changed(own.saved, before);
      },
    };
  };
  const names = () => store.state.layouts.map(({ name }) => name);
  return { store, chart, names, errors };
}

export const volume = (height: number): SavedChart => ({ layout: { volume: { height } } });
export const heightOf = ({ own }: { own: { saved: SavedChart } }) => own.saved.layout?.volume?.height;

/** A server with one trader, and what can go wrong on the way to it. */
export function layoutServer(now: () => number = () => 1) {
  const [rows, earlier] = [new Map<string, LayoutRow>(), new Map<string, readonly EarlierLayout[]>()];
  const on = {
    loses: null as 'request' | 'answer' | null,
    wait: () => Promise.resolve() as Promise<unknown>,
    saves: 0,
  };
  const listeners = new Set<() => void>();
  const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));
  const lost = () => {
    throw new Error('offline');
  };
  const storage: LayoutStorage = {
    async load() {
      await on.wait();
      return on.loses ? lost() : copy([...rows.values()]);
    },
    async save(changes: readonly LayoutChange[]) {
      const sent = copy(changes);
      await on.wait();
      if (on.loses === 'request') {
        lost();
      }
      on.saves++;
      const answers = copy(applyLayouts({ rows, earlier }, sent, now()));
      return on.loses ? lost() : answers;
    },
    earlier: async (id) => copy(earlier.get(id) ?? []),
    watch(changed) {
      listeners.add(changed);
      return () => void listeners.delete(changed);
    },
  };
  return { rows, earlier, on, storage, tell: () => listeners.forEach((changed) => changed()) };
}

/** All that is on its way has arrived. */
export const settled = () => new Promise((resolve) => setImmediate(resolve));

/** A page of a trader on a device of its own. `browser`: one that was there before. */
export function device(
  server: ReturnType<typeof layoutServer>,
  browser = browserHere(),
  storage: LayoutStorage = server.storage,
  now = 1,
) {
  const timers = new FakeClock();
  const page = pageOf(browser.tab(), { now }, storage, timers);
  return {
    ...page,
    /** Step by step: what is asked is answered long before its time is over. */
    async after(milliseconds: number) {
      await settled();
      for (let left = milliseconds; left > 0; left -= 1000) {
        timers.advance(Math.min(left, 1000));
        await settled();
      }
    },
  };
}
/** The settings of the chart `main` in each layout that the server has. */
export const stored = (server: ReturnType<typeof layoutServer>) =>
  [...server.rows.values()].flatMap(({ id, value }) =>
    id === 'person' ? [] : [(value as any)?.charts.main?.settings ?? value],
  );
