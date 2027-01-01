import type { ModuleSettings } from '../module-types.ts';
import { readNames } from './options.ts';
import type { EventSettings } from './types.ts';

type Settings = ModuleSettings<EventSettings<string>>;

export interface Visibility extends Settings {
  /** The page has other kinds now. */
  setAvailable(kinds: readonly string[]): void;
}

/**
 * Which kinds are hidden, of those that there are. A stored one that the page does not have now stays stored, and counts again when the
 * page has it again.
 */
export function visibility(settings: Settings, first: readonly string[]): Visibility {
  let available = first;
  let listeners: readonly (() => void)[] = [];
  let now: EventSettings<string> = { hidden: [] };
  const look = () => {
    const hidden = settings.now.hidden.filter((kind) => available.includes(kind));
    if (hidden.join('\n') === now.hidden.join('\n')) {
      return false;
    }
    now = Object.freeze({ hidden: Object.freeze(hidden) });
    return true;
  };
  const tell = () => {
    for (const listener of listeners) {
      listener();
    }
  };
  settings.watch(() => {
    look();
    tell();
  });
  return {
    get now() {
      return now;
    },
    get from() {
      return settings.from;
    },
    get fixed() {
      return settings.fixed;
    },
    get opened() {
      return settings.opened;
    },
    watch(listener) {
      listeners = [...listeners, listener];
      listener();
    },
    set(changes, home) {
      if (changes.hidden === undefined) {
        return settings.set(changes, home);
      }
      const wanted = readNames(changes.hidden, 'hidden');
      const others = settings.now.hidden.filter((kind) => !available.includes(kind) && !wanted.includes(kind));
      settings.set({ hidden: [...wanted, ...others] }, home);
    },
    setDefaults: (changes) => settings.setDefaults(changes),
    setAvailable(kinds) {
      available = kinds;
      if (look()) {
        tell();
      }
    },
  };
}
