import type { Content } from '../controls/content.ts';
import { because } from '../tell-page.ts';
import type { AnyOptions } from './options.ts';
import type { ChartEvent } from './types.ts';

/** The page hears that a trader has chosen one. True: it does the rest. If it throws, what we do is better than nothing. */
export function askPage(onPress: AnyOptions['onPress'], event: ChartEvent, report: (error: unknown) => void): boolean {
  if (!onPress) {
    return false;
  }
  let [isPrevented, isOver] = [false, false];
  const failed = (cause: unknown) => report(because(`"onPress" of the events failed for "${event.id}"`, cause));
  try {
    const answer: unknown = onPress({ event, preventDefault: () => void (isPrevented ||= !isOver) });
    if (answer instanceof Promise) {
      answer.catch(failed);
    }
  } catch (cause) {
    isPrevented = false;
    failed(cause);
  }
  isOver = true;
  return isPrevented;
}

/** What the page shows about one, for a `contentBox`. */
export const popupContent =
  (popup: NonNullable<AnyOptions['popup']>, event: ChartEvent): Content =>
  (element, { signal, close }) =>
    popup({ event, element, signal, close });
