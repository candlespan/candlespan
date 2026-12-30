import type { Language } from './types.ts';

/** The English text is the key of its translation, and what has none stays English. `{name}` stands for a value. */
export function translate(
  language: Language | undefined,
  english: string,
  values: Record<string, string | number> = {},
): string {
  // Not a string for a missing key, nor for one like "constructor". An empty one would hide that a price is not live.
  const text = language?.texts?.[english];
  // In one pass and through a function, because a value may itself contain `$&` or `{name}`.
  return (typeof text === 'string' && text.trim() ? text : english).replace(/\{(\w+)\}/g, (placeholder, name: string) =>
    Object.hasOwn(values, name) ? String(values[name]) : placeholder,
  );
}

/** So that no line ends in it. */
export const whole = (text: string) => text.replaceAll(' ', '\u00a0');

/** English, translated as `chart.text` does it. */
export interface ShownText {
  readonly text: string;
  readonly values?: Readonly<Record<string, string | number>> | undefined;
}
