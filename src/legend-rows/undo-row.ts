import type { Clock } from '../clock.ts';
import { legendRows } from '../legend-rows.ts';
import type { Layer, ModuleChart } from '../module-types.ts';
import type { UndoList } from '../undo.ts';

/** How long the row stays, in milliseconds: it covers candles, and nobody comes back for it later. */
const STAYS = 10_000;
/** And at most, after the mouse and the focus have left it. */
const STAYS_LEFT = 2000;

/** `Last` is what can be taken back, another object for each time. */
export interface UndoRowRules<Last extends object> {
  readonly last: () => Last | null;
  /** Asked in every frame. */
  labelOf(last: Last): string;
  isOn(): boolean;
  undo(): void;
}

/**
 * The row after a removal or a reset, the last one of the list. It has to watch the list after what puts its items on the
 * chart. `show` brings it to the newest state after a change of `isOn`, `end` is for the end of the chart.
 */
export function showUndoRow<Last extends object>(
  { main, text }: Pick<ModuleChart, 'main' | 'text'>,
  list: Pick<UndoList<unknown, never>, 'watch'>,
  on: UndoRowRules<Last>,
  clock: Clock,
): { show(): void; end(): void } {
  let shown: Last | null = null;
  let layer!: Layer;
  let takeOff: (() => void) | undefined;
  let stopTimer = () => {};
  let isOver = false; // its time
  let isHeld = false; // by the mouse or the focus

  const show = () => {
    const last = on.last();
    takeOff?.();
    takeOff = undefined;
    // The same row on the chart again is still under the mouse, and says nothing anew.
    if (last !== shown || !on.isOn()) {
      isHeld = false;
    }
    if (last !== shown) {
      stopTimer();
      isOver = false;
    }
    if (last && last !== shown) {
      const end = () => {
        if (isHeld) {
          return void (stopTimer = clock.after(STAYS_LEFT, end));
        }
        isOver = true;
        show();
      };
      stopTimer = clock.after(STAYS, end);
      // A new layer for each, or a second "SMA 20 removed" would be no news to a screen reader.
      layer = {
        range: () => null,
        draw() {},
        legend: legendRows(() => ({
          key: 'undo',
          label: on.labelOf(last),
          values: [],
          always: true,
          actions: [{ icon: 'undo', label: text('Undo'), run: () => on.undo() }],
          onHeld: (held) => void (isHeld = held),
        })),
      };
    }
    shown = last;
    if (last && !isOver && on.isOn()) {
      takeOff = main.addLayer(layer);
    }
  };
  list.watch(show);
  return { show, end: () => stopTimer() };
}
