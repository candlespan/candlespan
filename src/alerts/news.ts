import type { Alert } from './types.ts';

/**
 * For one account: gives those of each list that have fired since the first one, and each only once. A server can answer from an
 * older copy, where one that has fired waits again. One that nobody saw waiting counts if it is newer than all others that have
 * fired: it was made and has fired between two lists, and is no old record that a server has added.
 */
export function firedSince(): (alerts: readonly Alert[]) => readonly Alert[] {
  const waited = new Set<string>();
  const told = new Set<string>();
  let newest: number | null = null;
  return (alerts) => {
    const before = newest;
    const news = alerts
      .filter(({ id, fired }) => fired && !told.has(id) && before !== null && (waited.has(id) || fired.time > before))
      // The card has the last ones that it was told.
      .sort((a, b) => a.fired!.time - b.fired!.time);
    newest = Math.max(before ?? -Infinity, ...alerts.map(({ fired }) => fired?.time ?? -Infinity));
    for (const { id, fired } of alerts) {
      (fired ? told : waited).add(id);
    }
    return news;
  };
}
