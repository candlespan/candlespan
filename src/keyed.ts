import { isObject } from './tell-page.ts';

export interface Keyed {
  readonly key: string;
}

/**
 * A list that is put together entry by entry: each entry has a text as its `key`, and no two the same. An empty one is such
 * a list too.
 */
export function isKeyed(value: unknown): value is readonly Keyed[] {
  if (!Array.isArray(value)) {
    return false;
  }
  const keys = new Set(value.map((entry: unknown) => (isObject(entry) ? (entry as Partial<Keyed>).key : undefined)));
  return keys.size === value.length && [...keys].every((key) => typeof key === 'string');
}

/** With an entry for `key`, or without the one that is there: a press on a star. */
export const switched = <Key extends string>(
  all: readonly { readonly key: Key }[],
  key: Key,
): readonly { readonly key: Key }[] => {
  const others = all.filter((each) => each.key !== key);
  return others.length < all.length ? others : [...all, { key }];
};

export interface WithId {
  readonly id: string;
  readonly key?: string | undefined;
}

/** What it has there if that is a text, or else an empty one. */
export const textIn = (entry: unknown, name: string): string => {
  const text = isObject(entry) ? (entry as Record<string, unknown>)[name] : '';
  return typeof text === 'string' ? text : '';
};

export const hasId = (entry: unknown): entry is WithId => textIn(entry, 'id') !== '';

/**
 * Every entry with a text as its `name`, each with a key that no other one has. One without a key gets it from its place,
 * `sma~0`, so the same list always gives the same keys, and two tabs mean the same entry with it.
 */
export function keyed<Entry extends { readonly key?: string | undefined }>(
  entries: readonly unknown[],
  name: 'id' | 'symbol' | 'symbolId' = 'id',
): readonly (Entry & Keyed)[] {
  const used = new Set<string>();
  return entries.flatMap((entry, at) => {
    const own = textIn(entry, name);
    if (!own) {
      return [];
    }
    let { key } = entry as Entry;
    if (typeof key !== 'string' || used.has(key)) {
      key = `${own}~${at}`;
    }
    while (used.has(key)) {
      key += '~';
    }
    used.add(key);
    return (key === (entry as Entry).key ? entry : Object.freeze({ ...(entry as Entry), key })) as Entry & Keyed;
  });
}
