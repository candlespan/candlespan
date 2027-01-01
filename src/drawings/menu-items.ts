import { BIN, SETTINGS } from '../controls/icons.ts';
import type { ContextItem, ModuleChart } from '../module-types.ts';
import type { ChartDrawings } from './chart/chart-drawings.ts';
import { BACK, COPY, FRONT, HIDDEN, LOCK, UNLOCKED } from './icons.ts';

/** What the menu of a drawing has: the same as the bar of the selected one. `edit`: undefined on a page with buttons of its own. */
export function menuItems(
  drawings: ChartDrawings,
  text: ModuleChart['text'],
  key: string,
  edit: (() => void) | undefined,
): readonly ContextItem[] {
  const drawing = drawings.find(key);
  if (!drawing || !drawings.canChange) {
    return [];
  }
  const { locked = false } = drawing;
  return [
    ...(edit ? [{ key: 'settings', label: text('Settings'), icon: SETTINGS, box: 16 as const, run: edit }] : []),
    { key: 'copy', label: text('Copy'), icon: COPY, box: 16, run: () => void drawings.copy(key) },
    {
      key: 'lock',
      label: locked ? text('Unlock') : text('Lock'),
      icon: locked ? UNLOCKED : LOCK,
      box: 16,
      run: () => drawings.change(key, { locked: !locked }),
    },
    { key: 'hide', label: text('Hide'), icon: HIDDEN, box: 16, run: () => hideDrawing(drawings, key) },
    { key: 'front', label: text('Bring to front'), icon: FRONT, run: () => drawings.moveTo('front', key) },
    { key: 'back', label: text('Send to back'), icon: BACK, run: () => drawings.moveTo('back', key) },
    { key: 'remove', label: text('Delete'), icon: BIN, box: 16, run: () => drawings.remove(key) },
  ];
}

export function hideDrawing(drawings: ChartDrawings, key: string): void {
  drawings.change(key, { hidden: true });
  // Or it would still be seen.
  if (drawings.state.selected === key) {
    drawings.select(null);
  }
}
