import { applyLayouts, type LayoutRow, type LayoutStorage } from '@candlespan/layouts';

/** What your server does, here in the page: it answers after 300 ms, and forgets everything with a reload. */
export function createServer(isConnected: () => boolean) {
  // Yours has a table with the rows of all traders. Never let a page read or write those of another one.
  const rows = new Map<string, LayoutRow>();
  const devices = new Set<() => void>();

  /** A way over the network: nothing on the one side is the same object as on the other. */
  async function travel<T>(value: T): Promise<T> {
    await new Promise((resolve) => setTimeout(resolve, 300));
    if (!isConnected()) {
      throw new Error('No connection');
    }
    return JSON.parse(JSON.stringify(value));
  }

  const storage: LayoutStorage = {
    load: () => travel([...rows.values()]),
    async save(changes) {
      // This one call is the whole rule. Yours runs it in a transaction.
      const answers = applyLayouts({ rows }, await travel(changes));
      for (const tell of devices) {
        tell();
      }
      return travel(answers);
    },
    // As a message on your socket would.
    watch(changed) {
      devices.add(changed);
      return () => devices.delete(changed);
    },
  };
  return storage;
}
