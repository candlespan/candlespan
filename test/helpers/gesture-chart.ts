import { HitGesture, type HitEnd } from '../../src/chart/hit-gesture.ts';
import type { OwnMenus } from '../../src/menu-rules.ts';
import type { Drawn } from '../../src/chart/pane-frame.ts';
import type { HeldScale } from '../../src/chart/panes.ts';
import type { HitList, Layer } from '../../src/module-types.ts';
import { drawnPanes } from './drawn-panes.ts';
import { grabLine, type GrabLineOptions } from './grab-line.ts';

/** On the line of `lineOf`, 2 px below its middle. */
export const DOWN = { x: 50, y: 122 };

/** A chart with these layers in the main pane. */
export function chartOf(...layers: Layer[]) {
  const chart = {
    drawn: drawnPanes({ main: layers }) as Drawn | null,
    held: [] as (HeldScale | null)[],
    drags: 0, // that have begun
    watches: 0, // that have not ended
    watched: 0,
    lists: [] as HitList[], // that have been asked
    chosen: [] as [things: (string | undefined)[], asked: 'press' | 'menu'][], // by title
    cancel: (_reason: HitEnd) => {}, // as from outside of the pointer
    menus: null as Pick<OwnMenus, 'open'> | null,
  };
  const gesture = new HitGesture({
    hasMenus: () => chart.menus !== null,
    ask: (at, isAbove) => Boolean(('hit' in at && at.hit.menu?.(at.at)) || chart.menus?.open(at, isAbove)),
    drawn: () => chart.drawn,
    hold: (held) => void chart.held.push(held),
    dragged: () => void chart.drags++,
    watch(cancel) {
      chart.watches++;
      chart.watched++;
      chart.cancel = cancel;
      return () => void chart.watches--;
    },
    choose(list, things, asked) {
      chart.lists.push(list);
      chart.chosen.push([things.map(({ hit }) => hit.title), asked]);
    },
  });
  return { chart, gesture };
}

/** With a line at 180, which is at the height 120. */
export function lineOf(options?: GrabLineOptions) {
  const line = grabLine(180, options);
  return { line, calls: line.seen.calls, ...chartOf(line.layer) };
}
