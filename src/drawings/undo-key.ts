import type { ChartDrawings } from './chart/chart-drawings.ts';

/** Ctrl or Cmd with Z, and with Shift too for the other way, or Ctrl+Y as on Windows. False: it was another key, or there is nothing to do. */
export function takeUndo(
  drawings: Pick<ChartDrawings, 'state' | 'go'>,
  { key, ctrlKey, metaKey, altKey, shiftKey }: KeyboardEvent,
): boolean {
  if (!(ctrlKey || metaKey) || altKey) return false;
  const letter = key.toLowerCase();
  const way = letter === 'z' ? (shiftKey ? 'redo' : 'undo') : letter === 'y' && ctrlKey && !shiftKey ? 'redo' : null;
  if (!way || !drawings.state[way === 'undo' ? 'canUndo' : 'canRedo']) return false;
  drawings.go(way);
  return true;
}

/** For controls of ours: the chart asks for keys only while it has the focus itself. A field has an undo of its own. */
export function undoInside(element: HTMLElement, drawings: Parameters<typeof takeUndo>[0]): void {
  element.addEventListener('keydown', (event) => {
    if ((event.target as HTMLElement).matches('input') || !takeUndo(drawings, event)) return;
    event.preventDefault();
    event.stopPropagation();
  });
}
