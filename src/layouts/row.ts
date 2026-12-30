import { sameJson } from '../json.ts';
import { layoutTogether } from '../keeping/together.ts';

/** What is stored under an id. `value`: null for a layout that was removed. */
export interface Row {
  readonly id: string;
  readonly value: unknown;
  /** Its last change. */
  readonly at: number;
  /** The one of the storage that `value` comes from. Missing: the storage never had it. */
  readonly rev?: number;
  /** What the storage had with that number. Missing: the same as `value`. */
  readonly base?: unknown;
  /** What was sent, as long as nobody knows whether it has arrived. */
  readonly sent?: unknown;
  /** As in LayoutChange. */
  readonly keep?: true;
  /** It came to a browser that had none: what was there before there were layouts is not in it yet. */
  readonly isGiven?: true | undefined;
}

/** What the storage had with the number of this row. */
export const baseOf = (row: Row) => ('base' in row ? row.base : row.value);

/** Two states of a row in one browser that were both made from `before`. Of two changes of one value `mine` counts. */
export function rowsTogether(before: Row | null, mine: Row, theirs: Row): Row {
  const [isNewHere, isNewThere] = [mine, theirs].map(({ rev }) => rev !== before?.rev);
  // What the storage has said last is the ground, and the changes of the other one come on top of it.
  const isGround = isNewHere && (!isNewThere || (mine.rev ?? 0) > (theirs.rev ?? 0));
  const [ground, other] = isGround ? [mine, theirs] : [theirs, mine];
  // If both have heard of the storage, only what differs from its state is a change.
  const from = isNewHere && isNewThere ? baseOf(other) : before?.value;
  const value = layoutTogether(from, other.value, ground.value);
  const { base: _, isGiven, ...rest } = ground;
  const base = baseOf(ground);
  return {
    // What was sent with the same number has no answer yet.
    ...(other.rev === ground.rev && 'sent' in other && { sent: other.sent }),
    ...rest,
    value,
    at: Math.max(mine.at, theirs.at),
    ...(ground.rev !== undefined && !sameJson(base, value) && { base }),
    ...(other.keep && { keep: true }),
    ...(isGiven && other.isGiven && { isGiven }),
  };
}
