import { systemClock } from '../clock.ts';
import { pageErrors } from '../page-errors.ts';
import { setsIn } from '../storage/indicator-sets.ts';
import type { ChartError } from '../types.ts';
import { attachSets } from './sets/attach.ts';
import { presetsOf } from './sets/presets.ts';
import { SetStore } from './sets/store.ts';
import type { IndicatorSets, PresetSet, SetStorage } from './sets/types.ts';

export type {
  IndicatorSets,
  PresetSet,
  SavedSet,
  SetAnswer,
  SetBook,
  SetCall,
  SetChange,
  SetEntry,
  SetItem,
  SetReview,
  SetRow,
  SetsApi,
  SetsNow,
  SetStorage,
} from './sets/types.ts';
export type { ShownText } from '../text.ts';
export type { ChartError } from '../types.ts';

export type IndicatorSetsOptions<Presets extends readonly PresetSet[] = readonly PresetSet[]> = {
  /** Sets of yours, for every trader. */
  readonly available?: Presets | undefined;
  /** Your storage has thrown or has not answered. Default: `console.error`. */
  readonly onError?: ((error: ChartError) => void) | undefined;
} & (
  | {
      /** Your id of the trader, one that never changes: their own sets are in this browser. `removeLocalData(user)` takes them away. */
      readonly user: string;
      readonly storage?: undefined;
    }
  | {
      /** Your server, in the place of this browser. Null: only the sets of yours, and nobody can save. */
      readonly storage: SetStorage | null;
      readonly user?: undefined;
    }
);

/**
 * Whole lists of indicators by name: `indicators({ available, sets: indicatorSets({ user: user.id }) })`. A trader saves those of
 * a chart, and puts a set in the place of all indicators of another one. One for all charts of a trader. Throws for a wrong option.
 */
export function indicatorSets<const Presets extends readonly PresetSet[] = readonly []>(
  options: IndicatorSetsOptions<Presets>,
): IndicatorSets<Presets> {
  const { available = [], onError, user, storage } = options;
  const unknown = Object.keys(options).find((name) => !['available', 'onError', 'user', 'storage'].includes(name));
  if (unknown !== undefined) {
    throw new TypeError(`indicatorSets: unknown option "${unknown}"`);
  }
  if ((user === undefined) === (storage === undefined)) {
    throw new TypeError('indicatorSets: needs either "user" or "storage", or "storage: null" if nobody can save');
  }
  const items = presetsOf(available);
  const kept = storage === undefined ? setsIn(user) : storage;
  const store =
    kept &&
    new SetStore(
      kept,
      systemClock,
      pageErrors('indicators', () => onError),
    );
  return { presets: available as Presets, attach: (host) => attachSets(host, items, store) };
}
