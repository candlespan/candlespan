import { sameJson } from '../json.ts';
import { layoutTogether } from '../keeping/together.ts';

/** The id of the row with what belongs to the person. */
export const PERSON = 'person';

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
  /** What another tab or this one has sent before that, also without an answer. The oldest first. */
  readonly sentBefore?: readonly unknown[];
  /** As in LayoutChange. */
  readonly keep?: true;
  /** It came to a browser that had none: what was there before there were layouts is not in it yet. */
  readonly isGiven?: true | undefined;
}

/** What the storage had with the number of this row. */
export const baseOf = (row: Row) => ('base' in row ? row.base : row.value);

/** All that was sent and has no answer yet, the oldest first. */
export const sentOf = (row: Row): readonly unknown[] => [
  ...(Array.isArray(row.sentBefore) ? row.sentBefore : []),
  ...('sent' in row ? [row.sent] : []),
];

// shortcut: of more than these without an answer those after the first one are forgotten, raise it if a trader hides the page more often
// while a request runs. The first one stays: for a row that has no number yet, all that came after it is a change.
const REMEMBERED = 5;

/** The fields of a row in which all of these were sent. */
export function asSent(all: readonly unknown[]): Pick<Row, 'sent' | 'sentBefore'> {
  const each = all.filter((value, i) => !all.slice(i + 1).some((later) => sameJson(value, later)));
  const sentBefore = each.slice(0, -1);
  if (each.length > REMEMBERED) {
    sentBefore.splice(1, each.length - REMEMBERED);
  }
  return { ...(each.length && { sent: each.at(-1) }), ...(sentBefore.length && { sentBefore }) };
}

/** Something that nobody has sent yet, or whose answer was lost. */
export const isUnsent = (row: Omit<Row, 'id'>) =>
  'sent' in row || (row.rev === undefined ? row.value !== null : 'base' in row);

/**
 * What a row can do without in a full browser, the least first. It says what of a lost request has arrived, and most often the storage says that
 * again. `value` and `base` are the change of the trader, and stay. The same row: there is nothing to leave out.
 */
export const LIGHTER: readonly ((row: Row) => Row)[] = [
  (row) => {
    const { sentBefore, ...rest } = row;
    // What is a change since the storage had it says the base, and for a row without a number the first state that was sent.
    return sentBefore ? { ...rest, sent: row.rev === undefined ? sentOf(row)[0] : row.sent } : row;
  },
  (row) => {
    const { sent: _, sentBefore: __, ...rest } = row;
    // Of the person the storage would count over a change here, if nothing said that it comes from here.
    return 'sent' in row && isUnsent(rest) && (row.rev !== undefined || row.id !== PERSON) ? rest : row;
  },
];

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
    ...rest,
    // What was sent with the same number has no answer yet.
    ...(other.rev === ground.rev && asSent([...sentOf(other), ...sentOf(ground)])),
    value,
    at: Math.max(mine.at, theirs.at),
    ...(ground.rev !== undefined && !sameJson(base, value) && { base }),
    ...(other.keep && { keep: true }),
    ...(isGiven && other.isGiven && { isGiven }),
  };
}
