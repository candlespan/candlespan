import { sameJson } from '../json.ts';
import { isObject } from '../tell-page.ts';
import type { EarlierLayout, LayoutAnswer, LayoutChange, LayoutRow, StoredLayout } from './types.ts';

const HOUR = 3_600_000;
/** After such a pause the state from before it is kept. */
const PAUSE = 4 * HOUR;
const KEPT = 7;
/** Another tab or device that has the layout open still learns of its end from the empty row. */
const REMOVED_STAYS = 30 * 24 * HOUR;

export const isLayout = (value: unknown): value is StoredLayout => {
  const { version, charts, name } = (value ?? {}) as Partial<StoredLayout>;
  return version === 1 && isObject(charts) && (name === null || typeof name === 'string');
};

/** Whether `always` of a stored layout is one: another page or a server can have written anything there. */
export const isSymbol = (value: unknown): value is string => typeof value === 'string' && value !== '';

/** Of a layout or of what belongs to the person: a later version of this page has stored it. Nothing is written over it. */
export const isNewer = (value: unknown) => {
  const version = (value as { version?: unknown } | null)?.version;
  return typeof version === 'number' && version > 1;
};
/** What the trader reads then. */
export const NEWER = { text: 'Needs a newer version of this page' };

/** The earlier versions after a change now, the newest first. Null: they stay as they are. `keep`: what is there goes to them in any case. */
export function withEarlier(
  all: readonly EarlierLayout[],
  there: { readonly at: number; readonly value: unknown } | null | undefined,
  now: number,
  keep?: boolean,
): readonly EarlierLayout[] | null {
  if (!there || !isLayout(there.value) || (!keep && now - there.at < PAUSE)) {
    return null;
  }
  return [{ at: there.at, value: there.value }, ...all.filter(({ at }) => at !== there.at)].slice(0, KEPT);
}

/** Those that two tabs have kept, the newest first. */
export const earlierTogether = (mine: readonly EarlierLayout[], theirs: readonly EarlierLayout[]) =>
  [...theirs, ...mine.filter(({ at }) => !theirs.some((each) => each.at === at))]
    .sort((a, b) => b.at - a.at)
    .slice(0, KEPT);

export const isForgotten = ({ value, at }: { readonly value: unknown; readonly at: number }, now: number) =>
  value === null && now - at >= REMOVED_STAYS;

/**
 * The whole rule of a server that stores layouts, to call or to copy. `rows` and `earlier` are those of one trader, by id, and are changed
 * here. Read them, call this and write them in one transaction. Give the answers to the page. What is in `changes` comes from a browser:
 * check who has signed in and how large it is before.
 */
export function applyLayouts(
  {
    rows,
    earlier,
  }: { readonly rows: Map<string, LayoutRow>; readonly earlier?: Map<string, readonly EarlierLayout[]> | undefined },
  changes: readonly LayoutChange[],
  now = Date.now(),
): LayoutAnswer[] {
  for (const [id, row] of rows) {
    if (!isForgotten(row, now)) {
      continue;
    }
    rows.delete(id);
    earlier?.delete(id);
  }
  return changes.map(({ id, basedOn, value, keep }) => {
    const there = rows.get(id);
    // The same once more: the answer to it was lost.
    if (there && sameJson(there.value, value)) {
      return there;
    }
    // Nothing is stored. The page puts the two together and sends it again.
    if (basedOn !== (there?.rev ?? 0)) {
      return there ?? { id, rev: 0, value: null, at: now };
    }
    const kept = withEarlier(earlier?.get(id) ?? [], there, now, keep);
    if (kept) {
      earlier?.set(id, kept);
    }
    const row = { id, rev: (there?.rev ?? 0) + 1, value, at: now };
    rows.set(id, row);
    return row;
  });
}
