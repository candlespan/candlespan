import type { AnyTool } from '../tools/define.ts';
import type { StoredDrawing } from '../types.ts';
import type { ChartDrawings } from './chart-drawings.ts';
import type { Speech } from './speech.ts';

const ARROWS: Readonly<Record<string, readonly [bars: number, steps: number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
};

/** By the place of the key: with Alt a Mac writes another letter. AltGr of Windows is Ctrl and Alt. */
const isKeyOf = ({ key }: AnyTool, { code, altKey, ctrlKey, metaKey, shiftKey }: KeyboardEvent) =>
  key !== undefined && altKey && !ctrlKey && !metaKey && key === `${shiftKey ? 'Shift+' : ''}${code}`;

/** What the keys of the chart do with drawings, but for the undo. The result says whether a key was for them. */
export function drawingKeys(
  drawings: ChartDrawings,
  tools: () => readonly AnyTool[],
  speech: Speech,
): (event: KeyboardEvent) => boolean {
  let gesture = {}; // a key that is held is one step of the undo
  const selected = (): readonly [StoredDrawing, AnyTool] | null => {
    const drawing = drawings.find(drawings.state.selected ?? '');
    const tool = drawing && drawings.toolOf(drawing);
    return tool ? [drawing, tool] : null;
  };
  return (event) => {
    const { byHand } = drawings;
    const points = byHand?.draft.set.length ?? 0;
    const tool = tools().find((each) => isKeyOf(each, event));
    if (tool && drawings.canChange) {
      drawings.pick(tool);
      if (drawings.byHand) {
        drawings.byHand.moveCross(0, 0);
        speech.crosshair(drawings.byHand, true);
      }
      return true;
    }
    if (event.altKey || event.ctrlKey || event.metaKey) {
      return false;
    }
    const [bars, steps] = ARROWS[event.key] ?? [];
    const times = event.shiftKey ? 10 : 1;
    if (byHand) {
      if (bars !== undefined) {
        byHand.moveCross(bars * times, steps! * times);
        speech.crosshair(byHand, false);
      } else if (event.key !== 'Enter') {
        return false;
      } else if (!event.repeat) {
        byHand.setAtCross();
        const added = drawings.byHand === byHand ? null : selected();
        if (added) {
          speech.added(...added);
        } else if (byHand.draft.set.length > points) {
          speech.pointSet(byHand);
        }
      }
      return true;
    }
    const before = selected();
    if (!before || !drawings.canChange) {
      return false;
    }
    const [{ key, locked }, itsTool] = before;
    if (bars !== undefined) {
      // Then they move the chart, as without a drawing.
      if (locked) {
        return false;
      }
      if (!event.repeat) {
        gesture = {};
      }
      drawings.nudge(key, bars * times, steps! * times, gesture);
      speech.moved(...(selected() ?? before));
      return true;
    }
    // A Mac has no Delete key on most keyboards.
    if (!['Delete', 'Backspace'].includes(event.key)) {
      return false;
    }
    drawings.remove(key);
    speech.removed(itsTool);
    return true;
  };
}
