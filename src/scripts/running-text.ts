import type { StoredScript } from './types.ts';

/** The text that runs: that of the last version that worked. null: the script shows none. */
export const runningText = ({ source, runningSource }: StoredScript): string | null =>
  source === null ? null : (runningSource ?? source);
