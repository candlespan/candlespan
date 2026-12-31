import type { Hit, Layer, LegendRows } from '../module-types.ts';
import { OURS } from '../ours.ts';
import { guardHits } from './guard-hit.ts';

/** How a layer of a module is called. */
export interface LayerCalls {
  has(layer: Layer): boolean; // whether the module still has it
  /** For what the drawing code calls: throws a ModuleFailure. */
  guard<T>(run: () => T): T;
  /** For what the page or a person calls. Returns whether it went well. */
  run(run: () => void): boolean;
  /** Cancels what is held, and throws what that throws. The module calls all of them when it leaves. */
  readonly open: Set<(reason: string) => void>;
}

/**
 * The frame that is being drawn still has a layer that was taken back meanwhile. It is not called any more.
 * What a layer returns is read in here, because it can have getters: later it would be the chart that fails.
 */
export function guardLayer(layer: Layer, calls: LayerCalls): Layer {
  const call = <T>(run: () => T) => (calls.has(guarded) ? calls.guard(run) : undefined);
  let missed = false; // an update, and `changedFrom` is about the bars of the last one
  const guarded: Layer = {
    other: layer.other, // of a layer that `otherLayer` has made: no code of a module
    get order() {
      return call(() => layer.order);
    },
    get history() {
      return call(() => Number(layer.history ?? 0));
    },
    needsBefore: (time) => call(() => Boolean(layer.needsBefore?.(time))) ?? false,
    get future() {
      return call(() => layer.future) && ((index: number) => call(() => timeOf(layer.future!(index))) ?? 0);
    },
    update(data) {
      const told = missed ? { ...data, changedFrom: 0 } : data;
      missed = !calls.has(guarded);
      return call(() => layer.update?.(told));
    },
    range: (from, to) =>
      call(() => {
        const range = layer.range?.(from, to);
        return range && { min: range.min, max: range.max };
      }) ?? null,
    draw: (painter, frame) => call(() => layer.draw(painter, frame)),
    get legend() {
      return call(() => guardLegend(layer.legend, call, (run) => calls.has(guarded) && calls.run(run)));
    },
    hit(at, frame) {
      let hits: readonly Hit[] = [];
      // A pointer asks, and no frame: nobody there could catch a failure.
      const read = () => {
        const given = layer.hit?.(at, frame);
        hits = guardHits(given, () => calls.has(guarded), calls);
        return given; // an async one can still fail
      };
      if (calls.has(guarded)) {
        calls.run(read);
      }
      return hits;
    },
  };
  return guarded;
}

function timeOf(time: number): number {
  if (Number.isNaN(new Date(time).getTime())) {
    throw new TypeError('`future` of a layer has to give a time');
  }
  return time;
}

/** The row is read in there. Only what a person does with it comes later. */
function guardLegend(
  legend: LegendRows | undefined,
  call: <T>(run: () => T) => T | undefined,
  press: (run: () => void) => void,
): LegendRows | undefined {
  if (!legend) {
    return undefined;
  }
  // A chart cannot draw a row without it. Untyped code gets here too.
  if (legend.view?.[OURS] !== 'legend-rows') {
    throw new TypeError('The legend of a layer needs `legendRows` of @candlespan/core/legend-rows');
  }
  const guarded = (index: number) => {
    const row = call(() => legend(index));
    if (!row) {
      return null;
    }
    const { actions, onHeld } = row;
    return {
      ...row,
      actions: actions?.map((action) => ({ ...action, run: (button: HTMLElement) => press(() => action.run(button)) })),
      onHeld: onHeld && ((isHeld: boolean) => press(() => onHeld(isHeld))),
    };
  };
  return Object.assign(guarded, { view: legend.view });
}
