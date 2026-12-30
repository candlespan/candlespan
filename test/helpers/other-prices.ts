import type { Other } from '../../src/scale/others.ts';

/** Another symbol in the main pane, with a price or none at each bar. */
export const other = (name: string, prices: readonly (number | null)[], reaches = true): Other => ({
  key: { name },
  name,
  reaches,
  price: (index) => prices[index] ?? null,
});
