import type { ChartModule, Frame, Hold, Layer, PointerAt } from '../../src/module-types.ts';

export interface GrabLineOptions {
  own?: boolean; // in a pane of its own, from 0 to 100
  needsTap?: boolean; // a finger drags it only after a tap on it
  only?: 'press'; // it cannot be dragged
  menu?: boolean; // it hears of the right button, and whether it takes it
  cursor?: string;
}

/**
 * A module with one horizontal line that can be moved, as an author should write it: it keeps its distance to the pointer,
 * stays where the last move has put it, and goes back when the drag is cancelled. `seen.value` is where it is, and
 * `seen.calls` has the values under the pointer.
 */
export function grabLine(value: number, { own, needsTap, only, menu, cursor }: GrabLineOptions = {}) {
  const seen = { value, calls: [] as string[] };
  let tapped = false;
  let redraw = () => {};
  let frame: Frame; // the newest one: the pane can get another height during a drag

  const drag = (from: PointerAt): Hold => {
    const before = seen.value;
    const grip = frame.y(before) - from.y;
    let last = from.value;
    seen.calls.push(`drag ${last.toFixed(2)}`);
    return {
      move(at) {
        last = at.value;
        seen.calls.push(`move ${last.toFixed(2)}`);
        // Never where nobody can see it.
        seen.value = frame.value(Math.min(frame.height, Math.max(0, at.y + grip)));
        redraw();
      },
      release: ({ edge }) => void seen.calls.push(`release ${last.toFixed(2)}${edge ? ' edge' : ''}`),
      cancel(reason) {
        seen.calls.push(`cancel ${reason}`);
        seen.value = before;
        redraw();
      },
    };
  };

  const layer: Layer = {
    draw(painter, drawn) {
      frame = drawn;
      const y = frame.y(seen.value);
      painter.line([0, y, frame.width, y], 2, '#ff00ff');
    },
    hit(at, drawn) {
      frame = drawn;
      const drags = only !== 'press' && !(needsTap && at.touch && !tapped);
      return {
        distance: Math.abs(frame.y(seen.value) - at.y),
        cursor,
        press({ value, shift, ctrl }) {
          tapped = true;
          seen.calls.push(`press ${value.toFixed(2)}${shift ? ' shift' : ''}${ctrl ? ' ctrl' : ''}`);
        },
        ...(drags && { drag }),
        ...(menu !== undefined && { menu: ({ value }) => (seen.calls.push(`menu ${value.toFixed(2)}`), menu) }),
      };
    },
  };

  const module: ChartModule<'line'> = {
    name: 'line',
    attach(chart) {
      redraw = chart.redraw;
      const pane = own ? chart.addPane({ range: { min: 0, max: 100 } }) : chart.main;
      pane.addLayer(layer);
    },
  };
  return Object.assign(module, { seen, layer });
}
