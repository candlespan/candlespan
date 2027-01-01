import type { Unsent } from '../scripts/types.ts';
import { keysOf, ofWindow, type PlainStorage } from './user.ts';

const entryOf = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    // Whoever reads the entries says that there is one that nobody can read.
    return null;
  }
};

/** In localStorage, because it has to be written at once, also when the page ends. */
export function unsentIn<Entry>(user: string, local: () => PlainStorage = ofWindow.local): Unsent<Entry> {
  const start = `${keysOf(user)}unsent/script/`;
  return {
    read() {
      const storage = local();
      const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i)!).filter((key) =>
        key.startsWith(start),
      );
      return Object.fromEntries(keys.map((key) => [key.slice(start.length), entryOf(storage.getItem(key)!) as Entry]));
    },
    write(key, entry) {
      if (entry === null) {
        local().removeItem(start + key);
      } else {
        local().setItem(start + key, JSON.stringify(entry));
      }
    },
  };
}
