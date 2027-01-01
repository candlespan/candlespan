import type { Clock } from '../clock.ts';
import type { ModuleChart } from '../module-types.ts';
import type { Language } from '../types.ts';
import type { Undo } from '../undo.ts';
import { showUndoRow } from '../legend-rows/undo-row.ts';
import { isWaiting, type ActiveList, type ListItem } from './active-list.ts';
import { titleOf } from './indicator-layer.ts';
import type { UsedSet } from './sets/types.ts';

/** One whose place on the chart is another one now. */
export interface Moved {
  readonly is: 'moved';
  readonly item: ListItem;
}

export function showIndicatorsUndo(
  chart: Pick<ModuleChart, 'main' | 'text' | 'watch'>,
  list: Pick<ActiveList, 'watch'>,
  undo: Pick<Undo<ListItem, UsedSet | Moved>, 'last'>,
  on: { isOn(): boolean; undo(): void },
  clock: Clock,
): { show(): void; end(): void } {
  const { text } = chart;
  let language!: Language;
  chart.watch((state) => ({ language } = state));
  const labelOf = (last: NonNullable<(typeof undo)['last']>) => {
    if (last.is === 'reset') {
      return text('Indicators are the default ones');
    }
    if (last.is === 'set') {
      return text('Indicators of {name}', { name: last.name });
    }
    const { item } = last;
    const name = !isWaiting(item)
      ? titleOf(item, text, language.locale)
      : item.name === null
        ? item.entry.id
        : text(item.name);
    return last.is === 'moved' ? text('{name} moved', { name }) : text('{name} removed', { name });
  };
  return showUndoRow(chart, list, { ...on, last: () => undo.last, labelOf }, clock);
}
