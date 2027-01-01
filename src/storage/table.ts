import { keysOf } from './user.ts';

/** Its first word says what a row is, for example ['layout', id]. So another kind of work needs no other version of the database. */
export type RowKey = readonly [kind: string, ...string[]];

export interface LocalRows {
  get(key: RowKey): Promise<unknown>;
  /** `of`: only those whose key goes on with it. */
  all(kind: string, of?: string): Promise<unknown[]>;
  keys(kind: string): Promise<RowKey[]>;
  put(key: RowKey, value: unknown): void;
  remove(key: RowKey): void;
}

/** All that a trader has made in this browser. */
export interface LocalTable {
  /** One transaction: another tab waits for its end. What `work` waits for has to come from `rows`. If it throws, nothing of it stays. */
  change<T>(work: (rows: LocalRows) => Promise<T>): Promise<T>;
  /** Tells the other tabs that something of this kind has changed. */
  tell(kind: string): void;
  hear(kind: string, changed: () => void): () => void;
}

const ROWS = 'rows';

/** The name of the database of this trader. */
export const databaseOf = (user: string) => `${keysOf(user)}work`;

const answerOf = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

const open = (name: string) => {
  const request = indexedDB.open(name, 1);
  request.onupgradeneeded = () => request.result.createObjectStore(ROWS);
  return answerOf(request);
};

/** All keys that begin like this. A list comes after every text. */
const below = (start: readonly string[]) => IDBKeyRange.bound([...start], [...start, []]);

const rowsIn = (store: IDBObjectStore): LocalRows => ({
  get: (key) => answerOf(store.get([...key])),
  all: (...start) => answerOf(store.getAll(below(start.filter((part) => part !== undefined)))),
  keys: (kind) => answerOf(store.getAllKeys(below([kind]))) as unknown as Promise<RowKey[]>,
  put: (key, value) => void store.put(value, [...key]),
  remove: (key) => void store.delete([...key]),
});

/** Over IndexedDB, opened for each call, so that no tab holds up another one. Touches nothing before the first call. */
export function tableOf(user: string): LocalTable {
  const name = databaseOf(user);
  const heard = new Set<(kind: unknown) => void>();
  // One for telling and hearing: a tab does not hear itself.
  let channel: BroadcastChannel | undefined;
  const opened = () => {
    if (channel) {
      return channel;
    }
    channel = new BroadcastChannel(name);
    channel.onmessage = ({ data }) => [...heard].forEach((hears) => hears(data));
    return channel;
  };
  const rest = () => {
    if (heard.size) {
      return;
    }
    channel?.close();
    channel = undefined;
  };
  return {
    async change(work) {
      const database = await open(name);
      try {
        const transaction = database.transaction(ROWS, 'readwrite', { durability: 'strict' });
        const ended = new Promise<void>((resolve, reject) => {
          transaction.oncomplete = () => resolve();
          transaction.onabort = () => reject(transaction.error);
        });
        // It is asked for only after the work, and can have failed before.
        ended.catch(() => {});
        try {
          const result = await work(rowsIn(transaction.objectStore(ROWS)));
          await ended;
          return result;
        } catch (cause) {
          try {
            transaction.abort();
          } catch {} // It has ended by itself.
          throw cause;
        }
      } finally {
        database.close();
      }
    },
    tell(kind) {
      // It is stored already. Without this the other tabs learn it with their next save.
      try {
        opened().postMessage(kind);
        rest();
      } catch {}
    },
    hear(kind, changed) {
      const hears = (told: unknown) => {
        if (told === kind) {
          changed();
        }
      };
      heard.add(hears);
      opened();
      return () => {
        heard.delete(hears);
        rest();
      };
    },
  };
}
