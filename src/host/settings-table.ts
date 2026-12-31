import type { Field } from '../controls/inputs.ts';
import { plain } from '../json.ts';
import { reasonOf } from '../reason-of.ts';
import { flawOfValue } from '../settings-check.ts';
import type { Home } from '../settings-types.ts';
import { isObject } from '../tell-page.ts';

/** A stored value or a default, and what a module sees of it. With a `flaw` it does not fit, and does not count. */
export interface Judged {
  readonly content: unknown;
  readonly value?: unknown;
  readonly flaw?: string;
}

/** One setting of a table. */
export interface Part {
  readonly home: Home;
  /** Undefined for one with a `read`. */
  readonly field: Field | undefined;
  readonly default: Judged;
  /** `content` is frozen. */
  judge(content: unknown): Judged;
}

export const isHome = (home: unknown): home is Home => home === 'layout' || home === 'person';

type Entry = {
  [Name in 'home' | 'read' | 'type' | 'label' | 'default' | 'min' | 'max' | 'options' | 'labels']?: unknown;
};

function partOf(key: string, entry: Entry): Part {
  // By name, because a spread leaves out what an instance has from its class.
  const {
    home = 'layout',
    read,
    type,
    label,
    default: first,
    min,
    max,
    options,
    labels,
  } = isObject(entry) ? entry : {};
  if (typeof read !== 'function' && (read !== undefined || typeof type !== 'string')) {
    throw new TypeError(`"${key}" has to be a field, or to have a function "read"`);
  }
  if (key in {}) {
    throw new TypeError(`A setting cannot have the name "${key}"`);
  }
  if (!isHome(home)) {
    throw new TypeError(`The home of "${key}" has to be "layout" or "person", got "${reasonOf(home)}"`);
  }
  const field = read
    ? undefined
    : ({
        type,
        label,
        default: first,
        min,
        max,
        options: Array.isArray(options) ? [...options] : [],
        labels,
      } as unknown as Field);
  const judge = (content: unknown): Judged => {
    if (field) {
      const flaw = flawOfValue(field, content);
      return flaw === null ? { content, value: content } : { content, flaw };
    }
    try {
      const value: unknown = (read as (value: unknown) => unknown).call(entry, content);
      return value === undefined ? { content, flaw: 'read returned nothing' } : { content, value };
    } catch (cause) {
      return { content, flaw: reasonOf(cause) };
    }
  };
  let judged: Judged;
  try {
    judged = judge(field ? first : plain(first));
  } catch (cause) {
    judged = { content: first, flaw: reasonOf(cause) };
  }
  if (judged.flaw !== undefined) {
    throw new RangeError(`The default of "${key}" cannot be used: ${judged.flaw}`);
  }
  return { home, field, default: judged, judge };
}

/** The table of a module, read once: what its owner does with it later changes nothing. Throws for a wrong one. */
export function partsOf(table: unknown): Readonly<Record<string, Part>> {
  if (table === undefined) {
    return {};
  }
  if (!isObject(table)) {
    throw new TypeError('The settings have to be an object');
  }
  return Object.fromEntries(
    Object.keys(table).map((key) => [key, partOf(key, (table as Record<string, Entry>)[key]!)]),
  );
}
