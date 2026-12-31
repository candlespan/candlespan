import type { ScriptId } from './types.ts';

/** Signs that nobody sees make no other name. */
const seen = (name: string) => name.replace(/\p{Default_Ignorable_Code_Point}/gu, '');

/** Names for a list: of two scripts with the same one the younger is "Trend (2)". Nothing is stored of it. The ids sort by age. */
export function shownNames(
  scripts: readonly { readonly id: ScriptId; readonly name: string }[],
): ReadonlyMap<ScriptId, string> {
  const own = new Set(scripts.map(({ name }) => seen(name)));
  const counts = new Map<string, number>();
  return new Map(
    [...scripts]
      .sort((a, b) => (a.id < b.id ? -1 : 1))
      .map(({ id, name }) => {
        let count = (counts.get(seen(name)) ?? 0) + 1;
        // Somebody can have called one "Trend (2)".
        while (count > 1 && own.has(`${seen(name)} (${count})`)) {
          count++;
        }
        counts.set(seen(name), count);
        return [id, count > 1 ? `${name} (${count})` : name];
      }),
  );
}
