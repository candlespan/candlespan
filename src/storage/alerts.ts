import type { Alert, AlertAnswer, AlertChange, AlertList, AlertsHere } from '../alerts/types.ts';
import { isObject } from '../tell-page.ts';
import { refusalOf } from './refusal.ts';
import { tableOf, type LocalTable, type RowKey } from './table.ts';
import { texts } from './texts.ts';

const KIND = 'alerts';

type Row = Readonly<{ rev: number; alerts: readonly Alert[] }>;

const EMPTY: Row = { rev: 0, alerts: [] };

/** Nothing is written over a row that nobody can read. */
function rowOf(raw: unknown): Row {
  if (raw === undefined) {
    return EMPTY;
  }
  const { rev, alerts } = (isObject(raw) ? raw : {}) as Row;
  if (!Number.isSafeInteger(rev) || !Array.isArray(alerts)) {
    throw new TypeError('the alerts in this browser cannot be read');
  }
  return { rev, alerts };
}

/** It waits for the same price, chosen on the same bar. After a split the bar of the same time has another open. */
const isSameWait = (a: Alert, b: Alert) =>
  a.rule.price === b.rule.price &&
  a.rule.when === b.rule.when &&
  a.bar?.time === b.bar?.time &&
  a.bar?.interval === b.bar?.interval &&
  a.bar?.open === b.bar?.open;

/** One row for each feed, and one transaction for each change: of two tabs that see the same price only one lets an alert fire. */
export function alertsIn(
  user: string,
  feed: string,
  table: LocalTable = tableOf(user),
  now: () => number = Date.now,
): AlertsHere {
  const key: RowKey = [KIND, feed];
  // A tab does not hear itself.
  const own = new Set<() => void>();

  /** `next` of the alert, null to remove it, undefined to leave all as it is. */
  const write = async (
    id: string,
    change: (now: Alert | undefined, rev: number) => Alert | null | undefined,
  ): Promise<AlertList | null> => {
    const answer = await table.change(async (rows) => {
      const row = rowOf(await rows.get(key));
      // Not from 1 on: when somebody has cleared the data, the open tabs still know the number of before, and a lower one is old for them.
      const rev = Math.max(row.rev + 1, now());
      const next = change(
        row.alerts.find((each) => each.id === id),
        rev,
      );
      if (next === undefined) {
        return null;
      }
      const others = row.alerts.filter((each) => each.id !== id);
      const written: Row = { rev, alerts: next ? [...others, next] : others };
      rows.put(key, written);
      return written;
    });
    if (answer) {
      table.tell(KIND);
      for (const changed of [...own]) {
        changed();
      }
    }
    return answer;
  };

  const nextOf =
    (change: AlertChange) =>
    (now: Alert | undefined, rev: number): Alert | null | undefined => {
      if (change.kind === 'create') {
        return now ? undefined : { ...change.value, id: change.id, rev, fired: null };
      }
      if (!now || now.rev !== change.basedOn) {
        return undefined;
      }
      if (change.kind === 'remove') {
        return null;
      }
      return now.fired ? undefined : { ...now, ...change.value, rev };
    };

  return {
    onlyHere: true,
    getAlerts: () => table.change(async (rows) => rowOf(await rows.get(key))),
    async save(change): Promise<AlertAnswer> {
      try {
        return (await write(change.id, nextOf(change))) ?? { refused: { text: texts.changed } };
      } catch (cause) {
        // Nothing of the transaction stays, so this is no lost answer.
        return refusalOf(cause);
      }
    },
    // Not by its revision: another tab can have changed its message just now, and nobody would ever see that price again.
    fire: (item, fired) =>
      write(item.id, (now, next) =>
        now && isSameWait(now, item) && !now.paused && !now.fired ? { ...now, fired, rev: next } : undefined,
      ),
    watch(changed) {
      const hears = () => changed();
      own.add(hears);
      const leave = table.hear(KIND, hears);
      return () => {
        own.delete(hears);
        leave();
      };
    },
  };
}
