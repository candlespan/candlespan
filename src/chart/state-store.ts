import { isObject } from '../tell-page.ts';
import type { ChartState } from '../types.ts';

type Listener<State> = (state: State) => void;

/**
 * Whether two values of a state have the same content. The deepest are the groups in `theme.defaults`,
 * three levels down. What the page put below them could refer to itself, so there only the same object is equal.
 */
export function same(a: unknown, b: unknown, depth = 3): boolean {
  if (Object.is(a, b)) {
    return true;
  }
  if (!depth || !isObject<Record<string, unknown>>(a) || !isObject<Record<string, unknown>>(b)) {
    return false;
  }
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => key in b && same(a[key], b[key], depth - 1));
}

/** Watchers that still change the state after so many rounds will never agree. */
const MAX_ROUNDS = 100;

/** The state of a chart, or of the settings in it, told to its watchers when it changes. */
export class StateStore<State extends object = ChartState> {
  private state: State;
  private telling = false;
  private readonly watchers = new Set<Listener<State>>();

  constructor(initial: State) {
    this.state = initial;
  }

  get current(): State {
    return this.state;
  }

  /** An `info`, `theme` or `language` with equal content stays the object it was: the page may compare by identity. */
  set(next: State): void {
    this.hold(next)();
  }

  /** Takes it as `set` does, and tells nobody until the page calls what this returns. */
  hold(next: State): () => void {
    const old: Partial<Record<string, unknown>> = { ...this.state };
    // The sessions of a weekday in `info.hours` lie one level deeper than anything else.
    const entries = Object.entries(next).map(
      ([key, value]) => [key, same(old[key], value, key === 'info' ? 4 : 3) ? old[key] : value] as const,
    );
    if (entries.every(([key, value]) => value === old[key])) {
      return () => {};
    }
    const held = Object.freeze(Object.fromEntries(entries)) as unknown as State;
    this.state = held;
    return () => {
      // Called by a watcher: the running report tells it, after that watcher has returned. A newer one has told its own.
      if (!this.telling && this.state === held) {
        this.report([...this.watchers]);
      }
    };
  }

  /** With `now` the listener also hears the current state, before this returns. */
  watch(listener: Listener<State>, now = false): () => void {
    this.watchers.add(listener);
    if (now && this.telling) {
      this.tell(listener, this.state);
    } else if (now) {
      this.report([listener]);
    }
    return () => void this.watchers.delete(listener);
  }

  private report(listeners: readonly Listener<State>[]): void {
    this.telling = true;
    const ignored = new Set<Listener<State>>();
    try {
      for (let round = 1; ; round++) {
        const told = this.state;
        const changer = listeners.find((listener) => {
          this.tell(listener, told);
          return this.state !== told;
        });
        if (!changer) {
          return;
        }
        if (round === MAX_ROUNDS) {
          console.error('candlespan: state listeners keep changing the state, now ignoring them');
        }
        // The others still have to end on the state that the chart is in. An ignored one can end on an older state.
        if (round >= MAX_ROUNDS) {
          ignored.add(changer);
        }
        // Start over with the newer state.
        listeners = [...this.watchers].filter((listener) => !ignored.has(listener));
      }
    } finally {
      this.telling = false;
    }
  }

  private tell(listener: Listener<State>, state: State): void {
    if (!this.watchers.has(listener)) {
      return;
    }
    try {
      listener(state);
    } catch (error) {
      console.error('candlespan: a state listener threw', error);
    }
  }
}
