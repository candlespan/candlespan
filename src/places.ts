import type { PlaceRules } from './module-types.ts';
import { OURS } from './ours.ts';
import type { OwnPlaceRules } from './place-rules.ts';
import { ShowPlace } from './places/show-place.ts';

export type { PlaceRules } from './module-types.ts';

const rules: OwnPlaceRules = { [OURS]: 'places', create: (chart) => new ShowPlace(chart) };

/** What brings times and prices into the plot, for `show` of a chart. */
export const places: PlaceRules = rules;
