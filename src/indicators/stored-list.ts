import { plain } from '../json.ts';
import { hasId, keyed, type Keyed } from '../keyed.ts';
import type { Home } from '../module-types.ts';
import type { ActiveIndicator } from './options.ts';

/** An entry as it is stored. Everything in it that we do not know stays in it. */
export type KeyedIndicator = ActiveIndicator & Keyed;

/** Where the list is kept. */
export interface ListStore {
  /** The same object until something changes. */
  readonly now: readonly KeyedIndicator[];
  readonly from: 'page' | Home;
  /** Another number: this is the list of another layout, also when it looks the same. */
  readonly opened: number;
  /** Undefined: the one of the page again. */
  set(active: readonly KeyedIndicator[] | undefined, home?: Home): void;
}

/** What the setting takes. Its own result goes through unchanged. */
export function readActive(value: unknown): readonly KeyedIndicator[] {
  if (!Array.isArray(value)) {
    throw new TypeError('The indicators have to be a list');
  }
  return keyed<ActiveIndicator>(value);
}

/** The list of the page. Whatever it does with its own one later, this stays. */
export interface StartingList {
  readonly active: readonly KeyedIndicator[];
  /** Where each entry of `active` stood in `initial`. */
  readonly places: readonly number[];
  /** What is left out, and why. `at` is -1 for what is no list. */
  readonly flaws: readonly { readonly at: number; readonly why: Error }[];
}

/** Never throws: it may have been saved long ago. */
export function startingList(initial: unknown): StartingList {
  if (!Array.isArray(initial)) {
    return { active: [], places: [], flaws: [{ at: -1, why: new TypeError('"initial" has to be a list') }] };
  }
  const flaws: { at: number; why: Error }[] = [];
  // One by one: what JSON cannot write costs only its own entry.
  const entries = Array.from(initial, (entry: unknown, at) => {
    try {
      const own = plain(entry);
      if (hasId(own)) {
        return own;
      }
      throw new TypeError('It has no id');
    } catch (why) {
      flaws.push({ at, why: why as Error });
      return undefined;
    }
  });
  return { active: keyed<ActiveIndicator>(entries), places: entries.flatMap((entry, at) => (entry ? at : [])), flaws };
}
