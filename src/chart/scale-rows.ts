import type { ScaleAbout, ScaleInUse } from '../scale/scale-in-use.ts';
import { translate } from '../text.ts';

/** What a trader has to know about the scale, null for prices on a linear one that was chosen. A screen reader hears it when `key` is another one. */
export function scaleNote(
  scale: ScaleInUse,
  about: ScaleAbout,
): { readonly key: string; readonly label: string } | null {
  const { logarithm, linearFor, rules } = scale;
  const { language } = about;
  const parts: string[] = [];
  if (logarithm) {
    parts.push(translate(language, 'Log'));
  } else if (linearFor !== null) {
    parts.push(translate(language, 'Linear: {symbol} has a price near or below 0', { symbol: linearFor }));
  }
  const counted = rules?.note(scale, about);
  if (counted) {
    parts.push(counted.label);
  }
  return parts.length ? { key: JSON.stringify([!logarithm, linearFor, counted?.key]), label: parts.join(' · ') } : null;
}
