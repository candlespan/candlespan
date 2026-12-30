import { vi } from 'vitest';
import type { LocalTable, RowKey } from '../../../src/storage/table.ts';

/** One transaction after the other, as IndexedDB has them. The real one is in test/browser/alerts-here.spec.ts. */
export function memoryTable(): LocalTable & { tell: ReturnType<typeof vi.fn<(kind: string) => void>> } {
  const rows = new Map<string, unknown>();
  let last: Promise<unknown> = Promise.resolve();
  const found = (start: readonly string[]) =>
    [...rows]
      .map(([key, value]) => [JSON.parse(key) as RowKey, value] as const)
      .filter(([key]) => start.every((part, i) => key[i] === part))
      .sort(([a], [b]) => (a.join() < b.join() ? -1 : 1));
  return {
    change(work) {
      const run = () =>
        work({
          get: async (key) => rows.get(JSON.stringify(key)),
          all: async (...start) => found(start.filter((part) => part !== undefined)).map(([, value]) => value),
          keys: async (kind) => found([kind]).map(([key]) => key),
          put: (key, value) => void rows.set(JSON.stringify(key), value),
          remove: (key) => void rows.delete(JSON.stringify(key)),
        });
      const done = last.then(run);
      last = done.catch(() => {});
      return done;
    },
    tell: vi.fn<(kind: string) => void>(),
    hear: () => () => {},
  };
}
