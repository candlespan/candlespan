import type { EventIndex, Placed } from './groups.ts';
import type { Looks } from './looks.ts';
import type { SignColors } from './paint.ts';
import type { FeedState } from './source.ts';
import type { Words } from './words.ts';

/** All that the dialog is drawn from. */
export interface Scene {
  readonly index: EventIndex;
  /** The indexes of the bars in sight. */
  readonly bars: { readonly from: number; readonly to: number };
  readonly available: readonly string[];
  readonly hidden: readonly string[];
  /** The page has taken the choice from the trader. */
  readonly isFixed: boolean;
  readonly feed: Pick<FeedState, 'state' | 'isLost' | 'isWithoutComing'>;
  /** The short name of the symbol. */
  readonly symbol: string;
  readonly now: number;
  readonly words: Words;
  readonly looks: Looks;
  readonly colors: SignColors | undefined;
  /** Its price is not in the plot, or is covered there. */
  hasNoRoom(placed: Placed): boolean;
}
