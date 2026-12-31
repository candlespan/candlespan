import { button, hasTouch } from '../controls/button.ts';
import { setText } from '../controls/element.ts';
import type { createPressGuard } from '../controls/meant.ts';
import type { ModuleChart } from '../module-types.ts';
import type { ChartDrawings } from './chart/chart-drawings.ts';
import { undoInside } from './undo-key.ts';

const GAP = 8;

/** The button that ends a drawing with as many points as it has now. It stands where the bar of that drawing comes next. */
export function createFinish(
  { main, text, focus }: Pick<ModuleChart, 'main' | 'text' | 'focus'>,
  drawings: ChartDrawings,
  { meant }: Pick<ReturnType<typeof createPressGuard>, 'meant'>,
  press: () => void,
): { show(): void; hide(): void } {
  const element = button(
    null,
    // `data-with-input`: it is pressed while the tool has every press in the plot.
    { 'data-part': 'drawing-finish', 'data-with-input': '' },
    { fill: 'primary', color: 'primary-foreground', main: true },
  );
  if (hasTouch()) {
    element.style.minHeight = '44px';
  }
  element.addEventListener('click', (event) => {
    if (!meant(event)) {
      return;
    }
    press();
    // The button is gone, and the focus was in it.
    focus();
  });
  undoInside(element, drawings);
  let takeOff: (() => void) | undefined;
  return {
    show() {
      setText(element, text('Finish'));
      takeOff ??= main.addElement(element, ({ width, legendHeight }) => ({
        x: Math.max(0, (width - element.offsetWidth) / 2),
        y: legendHeight + GAP,
      }));
    },
    hide() {
      takeOff?.();
      takeOff = undefined;
    },
  };
}
