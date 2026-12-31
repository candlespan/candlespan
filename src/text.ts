import { isObject } from './tell-page.ts';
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
    // An answer of a server can have null here.
    Object.hasOwn(values ?? {}, name) ? String(values[name]) : placeholder,
  );
}

/** So that no line ends in it. */
export const whole = (text: string) => text.replaceAll(' ', '\u00a0');

/** English, translated as `chart.text` does it. */
export interface ShownText {
  readonly text: string;
  readonly values?: Readonly<Record<string, string | number>> | undefined;
}

/** Of what an answer of a page has in its place. */
export function isShownText(shown: unknown): shown is ShownText {
  if (!isObject<ShownText>(shown) || typeof shown.text !== 'string') {
    return false;
  }
  // Many servers write null for a field that they leave out.
  const values = shown.values ?? {};
  return isObject(values) && Object.values(values).every((value) => ['string', 'number'].includes(typeof value));
}
