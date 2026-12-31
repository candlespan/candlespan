import { sameJson } from '../../json.ts';
import type { StoredDrawing } from '../types.ts';

/** One drawing before and after a change. Null: it was not there. `at`: its place in the list, for one that comes back. */
export interface Part {
  readonly key: string;
  readonly at: number;
  readonly before: StoredDrawing | null;
  readonly after: StoredDrawing | null;
  /** Its new place among the others, if it gets another one. */
  readonly to?: number | undefined;
}

/** What another chart has to know of it. */
export type Change = Pick<Part, 'key' | 'at' | 'after' | 'to'>;

const MOST = 100;

/** The drawings after these changes, in their order. */
export const put = (all: readonly StoredDrawing[], changes: readonly Change[]): readonly StoredDrawing[] =>
  changes.reduce((list, { key, at, after, to }) => {
    const isThere = list.some((each) => each.key === key);
    if (isThere && after && to !== undefined) {
      const others = list.filter((each) => each.key !== key);
      return [...others.slice(0, to), after, ...others.slice(to)];
    }
    if (isThere) {
      return list.flatMap((each) => (each.key !== key ? each : after ? after : []));
    }
    return after ? [...list.slice(0, at), after, ...list.slice(at)] : list;
  }, all);

/** What a trader can take back in one symbol, until the page ends. A step can be about several drawings. */
export class History {
  private done: readonly (readonly Part[])[] = [];
  private undone: readonly (readonly Part[])[] = [];
  private last: object | undefined; // the gesture of the newest step
  private before = this.undone; // what could be done again when that began

  get canUndo(): boolean {
    return this.done.length > 0;
  }

  get canRedo(): boolean {
    return this.undone.length > 0;
  }

  /**
   * Changes of one drawing with the same `gesture`, as the colors on the way through a color field, are one step. Not over a change
   * that somebody else has made between them, or an undo would take that back too. One that is back where it began is no step.
   */
  add(step: readonly Part[], gesture?: object): void {
    const [before] = this.done.at(-1) ?? [];
    const isSame =
      gesture !== undefined &&
      gesture === this.last &&
      before?.key === step[0]!.key &&
      sameJson(before.after, step[0]!.before);
    const isBack = isSame && sameJson(before.before, step[0]!.after);
    this.done = isSame
      ? [...this.done.slice(0, -1), ...(isBack ? [] : [[{ ...before, after: step[0]!.after }]])]
      : [...this.done, step].slice(-MOST);
    if (!isSame) {
      this.before = this.undone;
    }
    this.undone = isBack ? this.before : [];
    // Or its next change would be added to the step before it.
    this.last = isBack ? undefined : gesture;
  }

  /** One step back or forward, without what somebody else has changed since. Null: nothing is left of it, and it is dropped. */
  go(way: 'undo' | 'redo', all: readonly StoredDrawing[]): readonly Change[] | null {
    const isUndo = way === 'undo';
    const [from, to] = isUndo ? [this.done, this.undone] : [this.undone, this.done];
    const isAsLeft = ({ key, before, after }: Part) =>
      sameJson(all.find((each) => each.key === key) ?? null, isUndo ? after : before);
    const step = from.at(-1)?.filter(isAsLeft) ?? [];
    const [left, right] = [from.slice(0, -1), step.length ? [...to, step] : to];
    [this.done, this.undone] = isUndo ? [left, right] : [right, left];
    this.last = undefined;
    if (!step.length) {
      return null;
    }
    // The last one first, so that each finds its place again.
    return isUndo
      ? step
          .map(({ key, at, before, to }) => ({ key, at, after: before, ...(to !== undefined && { to: at }) }))
          .reverse()
      : step;
  }
}
