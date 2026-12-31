import type { HitList, OpenHitList } from '../module-types.ts';
import type { LayerCalls } from './guard-layer.ts';

/**
 * The list that a hit brings with `guarded`. It runs through the module of that hit. Whatever it throws, it is closed after
 * that, and nothing is pressed.
 */
export function guardList(
  given: HitList,
  has: () => boolean,
  calls: Pick<LayerCalls, 'run' | 'open' | 'guard'>,
): HitList {
  // Without a list nobody could be asked, and an order could be moved by mistake.
  if (typeof given.open !== 'function') {
    throw new TypeError('guarded has to be a list, such as hitList of @candlespan/core/hit-list');
  }
  return {
    open(question) {
      let list: OpenHitList | null = null;
      let isOpen = has();
      if (!isOpen) {
        return null;
      }
      const closed = (focus: boolean) => {
        if (!isOpen) {
          return;
        }
        isOpen = false;
        calls.open.delete(close);
        question.closed(focus);
      };
      const close = () => {
        try {
          list?.close();
        } finally {
          closed(false);
        }
      };
      calls.open.add(close);
      const opened = calls.run(() => {
        const made = given.open({ ...question, closed });
        if (made && made.element?.nodeType !== 1) {
          throw new TypeError('A list needs its element');
        }
        list = made;
      });
      if (!opened || !list || !isOpen) {
        closed(false);
        return null;
      }
      const { element } = list as OpenHitList;
      return {
        element,
        place: (frame) => {
          const point = isOpen ? calls.guard(() => list!.place(frame)) : null;
          return point && { x: point.x, y: point.y };
        },
        refresh: () => void (isOpen && calls.run(() => list!.refresh())),
        close: () => void calls.run(close),
      };
    },
  };
}
