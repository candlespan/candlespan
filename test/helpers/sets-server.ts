import type { SetAnswer, SetEntry, SetRow, SetStorage } from '../../src/indicators/sets.ts';

const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));

export const setNamed = (name: string, active: readonly SetEntry[] = [{ id: 'ema' }]) => ({
  id: `mine:${name}`,
  name,
  active,
});
export const rowOf = (rev: number, sets: SetRow['value']['sets'] = [], defaultId: string | null = null): SetRow => ({
  id: 'sets',
  rev,
  at: rev,
  value: { version: 1, sets, defaultId },
});

/** A server that does all that the documents ask for, `ms` after it is asked. `lost`: it stores, and only the answer goes. */
export function setsServer(row = rowOf(0), ms = 0) {
  const on = { row, ms, lost: false, failing: false };
  const later = () => (on.ms ? new Promise((resolve) => void setTimeout(resolve, on.ms)) : Promise.resolve());
  const storage: SetStorage = {
    async load() {
      await later();
      if (on.failing) {
        throw new Error('500');
      }
      return copy(on.row);
    },
    // As `fetch`: an aborted request that has not arrived does nothing.
    async save({ basedOn, value }, { signal }): Promise<SetAnswer> {
      const sent = copy(value);
      await later();
      signal.throwIfAborted();
      if (basedOn === on.row.rev) {
        on.row = { id: 'sets', rev: basedOn + 1, at: basedOn + 1, value: sent };
      }
      if (on.lost) {
        throw new Error('offline');
      }
      return copy(on.row);
    },
  };
  return { on, storage };
}
