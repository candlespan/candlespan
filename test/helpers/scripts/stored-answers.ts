import { readFileSync } from 'node:fs';
import type { Bar } from '../../../src/types.ts';

export interface StoredAnswers {
  readonly bars: readonly Bar[];
  /** `values`: by plot, null for none. */
  readonly programs: readonly {
    readonly code: string;
    readonly values: Readonly<Record<string, readonly (number | null)[]>>;
  }[];
}

/** What the functions of format 1 gave when it was made. No command writes it again: a changed number is a new format, and old scripts keep theirs. */
export const storedAnswers = (): StoredAnswers =>
  JSON.parse(readFileSync(new URL('../../stored/scripts-format-1.json', import.meta.url), 'utf8')) as StoredAnswers;

/** 'atr3 at bar 17: 1.25 and not 1.2500000000000002', null if every bit is the same. */
export function firstOther(
  stored: StoredAnswers['programs'][number]['values'],
  found: Readonly<Record<string, ArrayLike<number | string | null>>>,
): string | null {
  for (const [name, list] of Object.entries(stored)) {
    const bar = list.findIndex((value, i) => !Object.is(value ?? NaN, found[name]?.[i] ?? NaN));
    if (bar >= 0) {
      return `${name} at bar ${bar}: ${found[name]?.[bar]} and not ${list[bar]}`;
    }
  }
  return null;
}
