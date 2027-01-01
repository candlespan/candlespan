export type PlainStorage = Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem' | 'removeItem'>;

/** Asked every time, because the getter itself throws in some pages. */
export interface BrowserStorage {
  local(): PlainStorage;
  session(): PlainStorage;
}

/** `window` and not `globalThis`: Node has a storage of its own under that name, one for all users of a server. */
export const ofWindow: BrowserStorage = { local: () => window.localStorage, session: () => window.sessionStorage };

/** Null: nothing is left of it. */
export const put = (storage: PlainStorage, key: string, text: string | null) =>
  text === null ? storage.removeItem(key) : storage.setItem(key, text);

/**
 * 'candlespan/ann%2Fb/', for the id 'ann/b'. Throws a TypeError for what is no text or an empty one: all traders of a
 * computer would share their work.
 */
export function keysOf(user: string): string {
  if (typeof user !== 'string' || !user) {
    throw new TypeError('The id of the user has to be a text that is not empty');
  }
  return `candlespan/${encodeURIComponent(user)}/`;
}
