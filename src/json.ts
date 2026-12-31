/**
 * What JSON makes of a value, frozen down to the last level: whatever its owner does with it later, this stays. Throws for
 * what JSON does not have.
 */
export function plain(value: unknown): unknown {
  const text = JSON.stringify(value);
  // Undefined, a function or a symbol.
  if (text === undefined) {
    throw new TypeError('JSON has no such value');
  }
  return JSON.parse(text, (_, each) => Object.freeze(each));
}

/** By content, for what came out of JSON. The order of names does not count, that of a list does. A list is never an object. */
export function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) {
    return true;
  }
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b || Array.isArray(a) !== Array.isArray(b)) {
    return false;
  }
  return Object.keys({ ...a, ...b }).every((name) => sameJson(ownValue(a, name), ownValue(b, name)));
}

/** `name` comes from a file, so it can be "constructor". */
export const ownValue = (of: unknown, name: string): unknown =>
  typeof of === 'object' && of !== null && Object.hasOwn(of, name) ? (of as Record<string, unknown>)[name] : undefined;
