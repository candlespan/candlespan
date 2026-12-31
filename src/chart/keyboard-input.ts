import type { ChartControls } from './chart-controls.ts';
import { listen } from './listen.ts';
import type { ModuleKeys } from './module-keys.ts';

const PAN_SHARE = 0.1; // of the plot width
const ZOOM = 1.2;

/** `keys` has what modules take. They are asked first, and for every key: only they know whether Ctrl and Z is for them. */
export function attachKeyboardInput(
  root: HTMLElement,
  controls: ChartControls,
  keys: Pick<ModuleKeys, 'take'>,
): () => void {
  // Around the last bar, so it stays put; scrolled away from it, around the middle.
  const zoom = (factor: number) => controls.zoomBy(controls.lastBarX() ?? controls.plotWidth() / 2, factor);
  const own: Record<string, (shift: boolean) => void> = {
    ArrowLeft: (shift) => (shift ? controls.moveCrosshair(-1) : controls.panBy(controls.plotWidth() * PAN_SHARE, 0)),
    ArrowRight: (shift) => (shift ? controls.moveCrosshair(1) : controls.panBy(-controls.plotWidth() * PAN_SHARE, 0)),
    '+': () => zoom(ZOOM),
    '=': () => zoom(ZOOM), // '+' without shift
    '-': () => zoom(1 / ZOOM),
    '0': () => controls.resetPrice(),
    End: () => controls.toLatest(),
  };
  return listen(root, {
    keydown: (event) => {
      // Not the keys of a button in the chart.
      if (event.target !== root) {
        return;
      }
      const isPlain = !event.ctrlKey && !event.metaKey && !event.altKey;
      if (keys.take(event) || (isPlain && event.key === 'Escape' && controls.deselect())) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      // Not browser shortcuts such as ctrl and '+'.
      if (!isPlain) {
        return;
      }
      // Not prevented: the host may close a dialog with the same Escape.
      if (event.key === 'Escape') {
        return controls.setCrosshair(null);
      }
      const act = own[event.key];
      if (!act) {
        return;
      }
      event.preventDefault();
      act(event.shiftKey);
    },
  });
}
