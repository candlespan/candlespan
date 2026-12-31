import type { SetBook, SetRow, SetStorage } from '../indicators/sets/stored.ts';
import { sameJson } from '../json.ts';
import { refusalOf } from './refusal.ts';
import { tableOf, type LocalTable, type RowKey } from './table.ts';

const KIND = 'indicator-sets';
const KEY: RowKey = [KIND];
const EMPTY: SetBook = { version: 1, sets: [], defaultId: null };

/** The sets of one trader in this browser. */
export function setsIn(user: string, table: LocalTable = tableOf(user), now = Date.now): Required<SetStorage> {
  return {
    load: () =>
      table
        .change(async (rows) => ((await rows.get(KEY)) ?? { id: 'sets', rev: 0, at: 0, value: EMPTY }) as SetRow)
        .catch(refusalOf),
    async save({ basedOn, value }) {
      try {
        let isNew = false;
        // In one step, so that of two tabs one is first.
        const row = await table.change(async (rows) => {
          const there = (await rows.get(KEY)) as SetRow | undefined;
          if ((there?.rev ?? 0) !== basedOn || (there && sameJson(there.value, value))) {
            return there ?? { id: 'sets' as const, rev: 0, at: 0, value: EMPTY };
          }
          isNew = true;
          const next: SetRow = { id: 'sets', rev: basedOn + 1, at: now(), value };
          rows.put(KEY, next);
          return next;
        });
        if (isNew) {
          table.tell(KIND);
        }
        return row;
      } catch (cause) {
        return refusalOf(cause);
      }
    },
    watch: (changed) => table.hear(KIND, changed),
  };
}
