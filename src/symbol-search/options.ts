import { isPlace, noPlace, type ControlPlace } from '../controls/place.ts';
import { SEARCH_DEFAULTS } from '../controls/search/field.ts';
import type { SymbolMatch } from '../controls/search/matches.ts';

export type { SymbolMatch } from '../controls/search/matches.ts';

export type SymbolSearch = (text: string, signal: AbortSignal) => Promise<readonly SymbolMatch[]>;

export interface SymbolSearchOptions {
  search: SymbolSearch;
  /** Milliseconds from the last key to the search. Default 250. */
  delay?: number | undefined;
  /** Matches in the list. Default 50. */
  limit?: number | undefined;
  /** In the empty field. Default "Search symbols". Translated if the language has it. */
  placeholder?: string | undefined;
  /** Where the field stands: 'top', 'end' or an element of the page. Default 'top'. */
  place?: ControlPlace | undefined;
  /** False: no field, until `open()` of your page shows one. Default `true`. */
  controls?: boolean | undefined;
}

export type Settings = { [Name in keyof SymbolSearchOptions]-?: NonNullable<SymbolSearchOptions[Name]> };

type Defaults = Omit<Settings, 'search'>;

export const DEFAULTS: Defaults = Object.freeze({ ...SEARCH_DEFAULTS, place: 'top', controls: true });

/** What a timer can wait. A longer delay would be none. */
const LONGEST = 2 ** 31 - 1;

/** `current` with `changes`. Throws before anything is taken over, because a typo that does nothing is hard to find. */
export function withOptions(
  current: Defaults & { search?: SymbolSearch },
  changes: Partial<SymbolSearchOptions>,
): Settings {
  if (typeof changes !== 'object' || changes === null) {
    throw new TypeError('symbolSearch: options must be an object');
  }
  // Missing stays, `undefined` is the default. Not a spread, which would lose what an instance has from its class.
  const or = <Name extends keyof Settings>(name: Name) =>
    (name in changes ? (DEFAULTS as typeof current) : current)[name];
  const {
    search = or('search'),
    delay = or('delay'),
    limit = or('limit'),
    placeholder = or('placeholder'),
    place = or('place'),
    controls = or('controls'),
    ...others
  } = changes;
  const [unknown] = Object.keys(others);
  if (unknown !== undefined) {
    throw new TypeError(`symbolSearch: unknown option "${unknown}"`);
  }
  if (typeof search !== 'function') {
    throw new TypeError(`symbolSearch: "search" must be a function, got ${typeof search}`);
  }
  if (typeof delay !== 'number') {
    throw new TypeError(`symbolSearch: "delay" must be a number, got ${typeof delay}`);
  }
  // Written so that NaN is out too.
  if (!(delay >= 0 && delay <= LONGEST)) {
    throw new RangeError(`symbolSearch: "delay" must be from 0 to ${LONGEST}, got ${delay}`);
  }
  if (!Number.isInteger(limit) || limit < 1) {
    throw new RangeError(`symbolSearch: "limit" must be a whole number above 0, got ${limit}`);
  }
  if (typeof placeholder !== 'string') {
    throw new TypeError(`symbolSearch: "placeholder" must be a string, got ${typeof placeholder}`);
  }
  if (!isPlace(place)) {
    throw new TypeError(`symbolSearch: ${noPlace(place)}`);
  }
  if (typeof controls !== 'boolean') {
    throw new TypeError(`symbolSearch: "controls" must be a boolean, got ${typeof controls}`);
  }
  return { search, delay, limit, placeholder, place, controls };
}
