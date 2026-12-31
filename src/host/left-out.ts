import { isObject } from '../tell-page.ts';

/** Of an entry in a stored list. What has none cannot be told from the others. */
function keyOf(entry: unknown): string | undefined {
  const key = isObject(entry) ? (entry as { key?: unknown }).key : undefined;
  return typeof key === 'string' ? key : undefined;
}

/** `next` with the entries that `read` has left out of `stored`, each behind the one that it stood behind. */
export function withLeftOut(stored: unknown, read: unknown, next: unknown): unknown {
  if (!Array.isArray(stored) || !Array.isArray(read) || !Array.isArray(next)) {
    return next;
  }
  const known = new Set([...read, ...next].map(keyOf));
  const result: unknown[] = [...next];
  let place = 0; // behind the nearest entry before this one that is in the result. The front, if there is none
  for (const entry of stored as unknown[]) {
    const key = keyOf(entry);
    if (key === undefined) {
      continue;
    }
    if (!known.has(key)) {
      result.splice(place++, 0, entry);
    } else {
      const at = result.findIndex((each) => keyOf(each) === key);
      if (at >= 0) {
        place = at + 1;
      }
    }
  }
  return Object.freeze(result);
}
