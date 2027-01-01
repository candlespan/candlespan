import type { EarlierText } from '../scripts/types.ts';

/** The one of now, and 20 older ones. */
const MOST = 21;
/** Of them the newest that no other one of the same day takes the place of. */
const NEAR = 11;

/**
 * The text that goes when there are too many, the oldest first in `texts`. "Save" also means "try it", so 20 are used up in minutes: first goes
 * one that is there again later, so to restore a text pushes out no other one, then an older one of a day that has a later one, then the oldest.
 */
export function textToDrop(texts: readonly EarlierText[]): EarlierText | undefined {
  if (texts.length <= MOST) {
    return undefined;
  }
  const isThereAgain = ({ source }: EarlierText, i: number) =>
    texts.some((other, at) => at > i && other.source === source);
  const dayOf = ({ at: time }: EarlierText) => new Date(time).toDateString();
  const isSameDay = (text: EarlierText, i: number) => i < texts.length - NEAR && dayOf(texts[i + 1]!) === dayOf(text);
  return texts.find(isThereAgain) ?? texts.find(isSameDay) ?? texts[0];
}
