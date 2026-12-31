// Checked by `npm run check` and never run: every @ts-expect-error has to be an error, and nothing else may be one.
import type { ChartModule, InputRules, TakenInput } from '../../src/index.ts';
import { pointInput, type PointInput } from '../../src/point-input.ts';

export const asks: ChartModule = {
  name: 'asks',
  attach({ takeInput }) {
    const taken: TakenInput = takeInput(
      pointInput({
        cursor: 'copy',
        move: (at, frame) => taken.cross(at && { index: at.index, value: frame.value(at.y) }),
        press({ value, shift }) {
          if (!shift) {
            taken.end();
          }
          return void value.toFixed(2);
        },
        drag: (at) =>
          at.touch
            ? {
                move: ({ value }) => void value,
                release: ({ edge }) => void edge.valueOf(),
                cancel: (reason) => void reason.trim(),
              }
            : null,
        cancel: (reason) => void reason.trim(),
      }),
    );
    taken.cross(null);
    // @ts-expect-error the functions alone are no rules
    takeInput({ press() {}, cancel() {} });
    // @ts-expect-error a crosshair has a bar and a price
    taken.cross({ index: 1 });
  },
};
// @ts-expect-error something has to be pressed
export const nothing: PointInput = { cancel() {} };
// @ts-expect-error everybody has to hear that it is over
export const endless: PointInput = { press() {} };
/** Rules of one's own: every press in the pane is a mark, and nothing is dragged. */
export const own: InputRules = ({ at, frame, run }) => ({
  grabs: () => false,
  takes: () => false,
  cursorAt: () => 'cell',
  over() {},
  press: (point, touch) => run(() => void at(point, touch)?.value.toFixed(frame()?.bars.length)),
  drag: () => false,
  move() {},
  release: () => true,
  cancel: () => false,
  end: (reason, told) => void [reason.trim(), told.valueOf()],
  leaves: () => false,
  cross() {},
  crossOn: () => undefined,
});
