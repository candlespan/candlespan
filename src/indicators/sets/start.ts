import type { Clock } from '../../clock.ts';
import type { SetsHost } from './types.ts';

/** Later than this a trader works on the chart already. */
const LONGEST = 2000; // ms

/** What becomes of the set for new charts. Both return whether they are done with it, and are asked again with every `look`. */
export interface Beginning {
  /** The chart is new, so the set can come. */
  begin(): boolean;
  /** It is too late for that, and the trader should know. `isNew`: undefined if nobody knows it of the chart yet. */
  late(isNew: true | undefined): boolean;
}

export interface Start {
  /** What a set needs may be there now. */
  look(): void;
  end(): void;
}

/**
 * Gives a new chart its set, once: one with nothing saved, still with the list, the symbol and the interval that it came with. Where a
 * module keeps the chart, that one has to say that it is new, or the set would go into a layout that the trader already has.
 */
export function startOf({ chart, store, canChange }: SetsHost, clock: Clock, { begin, late }: Beginning): Start {
  let isOver = false;
  let isDone = false;
  let isLate = false;
  let isKept = false; // by a module, in place of the page
  const { opened } = store;
  let first: string | undefined; // where it was at the start
  let place = '';

  const isNew = (): boolean | undefined => {
    const { now, isNew: ask } = chart.whole.saving;
    if (!canChange() || store.from !== 'page' || Object.keys(now.layout ?? {}).length) {
      return false;
    }
    return ask ? ask(look) : !isKept && store.opened === opened;
  };
  const look = () => {
    if (isOver || first === undefined) {
      return;
    }
    // One that comes later has put its own in the place of everything, also of a set.
    if (!isKept && chart.whole.saving.isNew) {
      isDone = !(isKept = true);
    }
    if (isDone) {
      return;
    }
    const answer = isNew();
    if (answer === false) {
      return end();
    }
    isDone = isLate ? late(answer) : answer === true && begin();
    if (isDone && isLate) {
      end();
    }
  };
  const giveUp = () => {
    isLate = true;
    look();
    if (isDone) {
      end();
    }
  };
  const cancel = clock.after(LONGEST, giveUp);
  const end = () => {
    isOver = true;
    cancel();
  };
  chart.watch(({ symbol, interval }) => {
    place = `${symbol} ${interval}`;
    if (first !== undefined && first !== place) {
      giveUp();
    }
  });
  // The other modules of the start have opened what they keep by then.
  queueMicrotask(() => {
    first = place;
    look();
  });
  return { look, end };
}
