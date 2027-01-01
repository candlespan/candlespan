import type { LegendViewRules, RowsWithView } from './controls/legend-view.ts';
import { rowsOf } from './legend-rows/read.ts';
import { RowsView } from './legend-rows/view.ts';
import type { LegendRow, LegendRows } from './module-types.ts';
import { OURS } from './ours.ts';

export type { LegendRow, LegendRows } from './module-types.ts';

const view: LegendViewRules = { [OURS]: 'legend-rows', create: (parts) => new RowsView(parts), read: rowsOf };

/**
 * For `legend` of a layer: its row in the legend of its pane, for the bar at `index`. The row is read at once, and what
 * is wrong with it is a failure of the module.
 */
export function legendRows(row: (index: number) => LegendRow | null | undefined): LegendRows {
  if (typeof row !== 'function') {
    throw new TypeError('legendRows needs a function');
  }
  const rows: RowsWithView = Object.assign((index: number) => readRow(row(index)), { view });
  return rows;
}

/** The whole of it, because it can have getters: later it would be the chart that fails. */
function readRow(row: LegendRow | null | undefined): LegendRow | null {
  if (!row) {
    return null;
  }
  const text = String(row.note?.text ?? '');
  return {
    key: row.key === undefined ? undefined : String(row.key),
    always: row.always,
    label: String(row.label),
    values: row.values.map(({ text, color, late, extra }) => ({
      text: String(text),
      color: String(color),
      ...(late && { late: true }),
      ...(extra && { extra: true }),
    })),
    note: text ? { text, kind: row.note!.kind === 'error' ? 'error' : 'quiet' } : undefined,
    actions: row.actions?.map((action) => ({
      icon: String(action.icon) as typeof action.icon,
      label: String(action.label),
      run: (button) => action.run(button),
    })),
    onHeld: row.onHeld && ((isHeld) => row.onHeld?.(isHeld)),
  };
}
