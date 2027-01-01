import type { Owner } from '../module-types.ts';
import type { InputValues } from './define.ts';
import { isShownText, type ShownText } from '../text.ts';
import { checkedLater, type LaterIndicator } from './later.ts';

/** Indicators that arrive later and can change, for example a list from your server. Stands in `available` like one indicator. */
export interface IndicatorSource<Id extends string = string> {
  /** Every id begins with it, so a saved entry can wait for this source. `available` throws for two sources with the same one. */
  readonly prefix: string;
  /** The same object until something changes. */
  readonly state: SourceState<Id>;
  /** Calls it now, and after every change. Returns the end of it. */
  watch(listener: () => void): () => void;
  /** Loads the list again. The last one stays until the new one is there. */
  reload(): void;
  /** What the modules of one chart can do for this source and for each other. `chart`: its `scope()`, which all of them get. */
  inChart?(chart: Owner): PartsInChart<Id>;
}

export interface PartsInChart<Id extends string = string> {
  /** Set by `indicators`: puts one on this chart, if it is not there. */
  add?(id: Id): void;
  /** Set by `indicators`: what was set of each of these on this chart. An input that is missing follows its default. */
  inputsOf?(id: Id): readonly InputValues[];
  /** Set by an editor: opens one, or a new one. Without it there is no "Edit" in the rows and nothing to begin one in the menu. */
  open?(id?: Id): void;
  /** Set with `open`: whether that one can be opened. */
  canOpen?(id: Id): boolean;
}

export interface SourceState<Id extends string = string> {
  /** Of the first list. Once it is there this stays 'ready', and `onError` hears of a later one that fails. */
  readonly status: 'loading' | 'ready' | 'failed';
  /** Why the list is not there, or a part of it. */
  readonly problem?: ShownText | undefined;
  /** What the row of an entry says that is not in the list, for example 'no longer in your list'. */
  readonly missing: ShownText;
  /** By id, for a set of indicators that says when one is not as it was saved. `lastWorking`: this version does not work, and an older one runs. */
  readonly versions?:
    | Readonly<Record<string, { readonly versionId: string; readonly lastWorking?: boolean | undefined }>>
    | undefined;
  /**
   * Each with its heading in the menu. `unfinished` are not in the menu. They are what this page cannot run: one that never
   * worked, a format or a kind of input or plot that it does not know, one that is blocked and not in the list any more. A row on the
   * chart whose id stands here loses its values and says the note.
   */
  readonly groups: readonly {
    readonly title: ShownText;
    readonly indicators: readonly LaterIndicator<Id>[];
    readonly unfinished?: readonly { readonly id: Id; readonly name: string; readonly note: ShownText }[] | undefined;
  }[];
}

export const isSource = (each: object): each is IndicatorSource => 'prefix' in each;

/** Throws for two sources with one prefix, and for a single indicator whose id begins with one. */
export function checkPrefixes(available: readonly ({ readonly id: string } | IndicatorSource)[]): void {
  const prefixes = available.filter(isSource).map(({ prefix }) => prefix);
  prefixes.forEach((prefix, i) => {
    if (!prefix || typeof prefix !== 'string') {
      throw new TypeError('A list in "available" needs a prefix for its ids');
    }
    // Also where one goes on after the other: an id that begins with both would belong to two.
    if (prefixes.some((other, j) => j !== i && prefix.startsWith(other))) {
      throw new RangeError(`Two lists in "available" have ids that begin with "${prefix}"`);
    }
    for (const each of available) {
      if (!isSource(each) && each.id.startsWith(prefix)) {
        throw new RangeError(`Indicator "${each.id}" has the prefix "${prefix}" of a list`);
      }
    }
  });
}

type Unfinished = NonNullable<SourceState['groups'][number]['unfinished']>[number];

/** What can be used of a state. */
export interface UsableState extends Pick<SourceState, 'status' | 'problem' | 'missing'> {
  /** Those with something to pick. */
  readonly groups: readonly { readonly title: ShownText; readonly indicators: readonly LaterIndicator[] }[];
  readonly definitions: ReadonlyMap<string, LaterIndicator>;
  readonly unfinished: ReadonlyMap<string, Unfinished>;
  /** The ids of what is in the state and was left out. */
  readonly refused: ReadonlySet<unknown>;
}

/** In place of a state that cannot be read. */
export const UNREADABLE: UsableState = {
  status: 'failed',
  missing: { text: '' },
  groups: [],
  definitions: new Map(),
  unfinished: new Map(),
  refused: new Set(),
};

function checkedUnfinished({ id, name, note }: Unfinished): Unfinished {
  if (typeof name !== 'string' || !isShownText(note)) {
    throw new TypeError(`Indicator "${id}": needs a name and a note`);
  }
  return { id, name, note };
}

/** Throws for one that cannot be read. `leaveOut` hears why a single indicator in it cannot be used. */
export function usableState(
  { status, problem, missing, groups }: SourceState,
  prefix: string,
  leaveOut: (cause: unknown) => void,
): UsableState {
  const texts = [missing, ...(problem === undefined ? [] : [problem]), ...groups.map(({ title }) => title)];
  if (!['loading', 'ready', 'failed'].includes(status) || !texts.every(isShownText)) {
    throw new TypeError('its state has a wrong shape');
  }
  const definitions = new Map<string, LaterIndicator>();
  const unfinished = new Map<string, Unfinished>();
  const refused = new Set<unknown>();
  const take = <T extends { readonly id: string }>(
    entries: readonly T[],
    check: (entry: T) => T,
    into: Map<string, T>,
  ): T[] =>
    entries.flatMap((entry) => {
      let id: unknown;
      try {
        ({ id } = entry);
        const checked = check(entry);
        if (!checked.id.startsWith(prefix)) {
          throw new RangeError(`Indicator "${checked.id}": its id does not begin with "${prefix}"`);
        }
        if (definitions.has(checked.id) || unfinished.has(checked.id)) {
          throw new RangeError(`Indicator "${checked.id}": its id is there twice`);
        }
        into.set(checked.id, checked);
        return [checked];
      } catch (cause) {
        refused.add(id);
        leaveOut(cause);
        return [];
      }
    });
  // All of these first: a study that can be used counts more than a note about it.
  const usable = groups.map(({ title, indicators }) => ({
    title,
    indicators: take(indicators, checkedLater, definitions),
  }));
  for (const group of groups) {
    take(group.unfinished ?? [], checkedUnfinished, unfinished);
  }
  return {
    status,
    problem,
    missing,
    groups: usable.filter(({ indicators }) => indicators.length),
    definitions,
    unfinished,
    refused,
  };
}
