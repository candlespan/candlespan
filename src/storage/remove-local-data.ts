import { databaseOf } from './table.ts';
import { keysOf, ofWindow, type BrowserStorage } from './user.ts';

const removeDatabase = (name: string) =>
  new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(name);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });

/** For `removeLocalData`. The other two are for a test. */
export async function removeFrom(
  user: string,
  browser: BrowserStorage = ofWindow,
  remove = removeDatabase,
): Promise<void> {
  const own = keysOf(user);
  const failures: unknown[] = [];
  for (const open of [browser.local, browser.session]) {
    try {
      const storage = open();
      const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i));
      for (const key of keys) {
        if (key?.startsWith(own)) {
          storage.removeItem(key);
        }
      }
    } catch (cause) {
      failures.push(cause);
    }
  }
  await remove(databaseOf(user)).catch((cause) => failures.push(cause));
  if (failures.length) {
    throw failures[0];
  }
}
