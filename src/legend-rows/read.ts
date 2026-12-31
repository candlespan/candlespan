import type { PaneRow, PaneRows } from '../controls/legend-view.ts';
import type { Layer } from '../module-types.ts';
import { translate } from '../text.ts';
import type { Language, Readout } from '../types.ts';

const ids = new WeakMap<Layer, number>();
let count = 0;

/** Unique in a chart, also with the same indicator twice, and the same after its row has moved to another pane. */
function keyOf({ layer, key, label }: PaneRow): string {
  if (!ids.has(layer)) {
    ids.set(layer, ++count);
  }
  return `${ids.get(layer)}:${key ?? label}`;
}

/** The rows as `onReadout` tells them. */
export function rowsOf(panes: readonly PaneRows[], language: Language): Pick<Readout, 'rows' | 'notices'> {
  const all = panes.flatMap(({ rows }, pane) => rows.map((row) => ({ row, pane })));
  const late = translate(language, ', late');
  const textOf = ({ label, values, note }: PaneRow) =>
    [label, ...values.map((value) => value.text + (value.late ? late : ''))].join(' ') + (note ? `: ${note.text}` : '');
  return {
    notices: all.flatMap(({ row }) => (row.always ? textOf(row) : [])),
    rows: all
      .filter(({ row }) => !row.always)
      .map(({ row, pane }) => ({
        key: keyOf(row),
        pane,
        label: row.label,
        values: row.values.map(({ text, color, late }) => ({ text, color, ...(late && { late }) })),
        ...(row.note && { note: row.note }),
      })),
  };
}
