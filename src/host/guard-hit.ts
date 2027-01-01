import type { ContextItem } from '../menu-types.ts';
import type { Hit, Hold } from '../module-types.ts';
import type { LayerCalls } from './guard-layer.ts';
import { guardList } from './guard-list.ts';

type HitCalls = Pick<LayerCalls, 'run' | 'open' | 'guard'>;

/**
 * One, several or none. Reads them all at once: a wrong one has to throw in here, as a failure of its module, and not later
 * in the chart. `has`: whether they may still be called.
 */
export function guardHits(
  given: Hit | readonly (Hit | null)[] | null | undefined,
  has: () => boolean,
  calls: HitCalls,
): readonly Hit[] {
  return [given].flat().flatMap((hit) => (hit ? guardHit(hit, has, calls) : []));
}

function guardHit(hit: Hit, has: () => boolean, calls: HitCalls): Hit {
  const { distance, cursor, icon, selected, covers, inside, guarded, items } = hit;
  const press = hit.press?.bind(hit);
  const drag = hit.drag?.bind(hit);
  const menu = hit.menu?.bind(hit);
  /** Undefined when it throws, or may not be called any more. */
  const ask = <T>(run: () => T): T | undefined => {
    let given: T | undefined;
    if (has()) {
      calls.run(() => (given = run()));
    }
    return given;
  };
  return {
    distance: Number(distance ?? NaN), // a missing one must not become 0
    cursor: cursor === undefined ? undefined : String(cursor),
    // Read again by whoever shows it: an open list must not go on saying what is no longer true.
    get title() {
      return ask(() => {
        const { title } = hit;
        return title == null ? undefined : String(title);
      });
    },
    icon: icon === undefined ? undefined : String(icon),
    selected: Boolean(selected),
    covers: Boolean(covers),
    inside: Boolean(inside),
    guarded: guarded ? guardList(guarded, has, calls) : undefined,
    press: press && ((at) => ask(() => press(at))),
    drag: drag && ((at) => guardHold(() => drag(at), has, calls)),
    menu: menu && ((at) => ask(() => menu(at)) === true), // a promise is no answer
    items:
      typeof items === 'function'
        ? (at) => {
            let list: readonly ContextItem[] = [];
            ask(() => {
              const given = items.call(hit, at);
              list = guardItems(given, has, calls);
              return given; // an async one can still fail
            });
            return list;
          }
        : items,
  };
}

/** The menu calls them later, and what they throw then is a failure of their module too. A promise is no list. */
const guardItems = (items: readonly ContextItem[], has: () => boolean, calls: HitCalls) =>
  Array.isArray(items)
    ? (items as readonly ContextItem[]).map((item) => ({
        ...item,
        run: () => void (has() && calls.run(() => item.run())),
      }))
    : [];

/** What `drag` returns hears of exactly one end, whatever the chart calls, and also when its module leaves. */
export function guardHold(drag: () => Hold, has: () => boolean, calls: HitCalls): Hold {
  let given: Hold | undefined; // of `drag`, and maybe no hold at all
  let hold: Hold | null = null; // until its end
  let ended: string | null = null; // before `drag` has returned
  /** Returns the hold that has to hear of it. */
  const end = () => {
    const told = hold;
    hold = null;
    calls.open.delete(leave);
    return told;
  };
  const leave = (reason: string) => {
    ended = reason;
    return end()?.cancel(reason);
  };
  const cancel = (reason: string) => void calls.run(() => leave(reason));
  /** The picture still has a layer that was taken back since the last frame. */
  const checkLayer = () => {
    if (!has()) {
      cancel('picture');
    }
  };
  if (has()) {
    calls.open.add(leave);
    // Two calls: an async `drag` is refused at once, and what it throws later is still followed.
    if (calls.run(() => (given = drag()))) {
      calls.run(() => void (hold = checkHold(given)));
    }
    if (ended !== null) {
      cancel(ended);
    }
  }
  return {
    move(at) {
      checkLayer();
      const held = hold;
      if (held) {
        calls.run(() => held.move(at));
      }
    },
    release(at) {
      checkLayer();
      calls.run(() => end()?.release(at));
    },
    cancel,
  };
}

function checkHold(hold: Hold | null | undefined): Hold {
  if ([hold?.move, hold?.release, hold?.cancel].every((each) => typeof each === 'function')) {
    return hold!;
  }
  throw new TypeError('What drag returns has to have the functions move, release and cancel');
}
