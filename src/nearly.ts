/** How much a value may differ, as a part of the largest one of its list: no eye sees that. */
const NO_CHANGE = 0.0001;

export const largestOf = (values: Float64Array) =>
  values.reduce((most, value) => Math.max(most, Math.abs(value) || 0), 0);

/** With a NaN on one side only they differ. */
export const differs = (value: number, old: number, largest: number) =>
  !Object.is(value, old) && !(Math.abs(value - old) <= NO_CHANGE * largest);
