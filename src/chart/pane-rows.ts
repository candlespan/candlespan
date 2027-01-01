import type { PaneRow, PaneRows, RowsWithView } from '../controls/legend-view.ts';
import type { ChartType, Layer } from '../module-types.ts';
import type { ScaleAbout, ScaleInUse } from '../scale/scale-in-use.ts';
import { translate } from '../text.ts';
import type { ChartConfig } from './config.ts';
import type { FrameLayout } from './frame-layout.ts';
import type { Note } from './legend-rows.ts';
import { layersOf, type PaneSource } from './panes.ts';
import { scaleNote } from './scale-rows.ts';

/** The rows of the layers in each pane at a bar, without the messages of the chart. An `index` of -1: there is no bar. */
export function paneRows(panes: readonly PaneSource[], layout: FrameLayout, index: number): PaneRows[] {
  const rowOf = (layer: Layer): PaneRow[] => {
    const legend = layer.legend as RowsWithView | undefined;
    const row = legend?.(index);
    return row ? [{ ...row, layer, view: legend!.view }] : [];
  };
  return panes.map((pane, i) => {
    const { top, height } = layout.panes[i]!;
    return { top, height, rows: index < 0 ? [] : layersOf(pane).flatMap(rowOf) };
  });
}

/** Those that the legend of the page lets through. */
export const legendRowsOf = (all: readonly PaneRows[], legend: ChartConfig['legend']): PaneRows[] =>
  all.map((pane) => ({ ...pane, rows: pane.rows.filter(({ always }) => always || (legend && legend.modules)) }));

/**
 * That the prices come late, that the shapes are no prices of the bars, whose numbers stand next to it, what the scale is,
 * and whose clock it is.
 * `change`: in percent, of the bar in the legend. It stands behind the words that say since when.
 */
export function notesOf(
  type: ChartType | undefined,
  scale: ScaleInUse,
  zone: string | null,
  late: string,
  about: ScaleAbout,
  change?: string,
): Note[] {
  const ofScale = scaleNote(scale, about);
  const notes = [
    late ? { label: late } : null,
    type?.derived ? { label: translate(about.language, type.name) } : null,
    ofScale && { ...ofScale, value: change },
    zone === null ? null : { label: zone },
  ];
  return notes.flatMap((note) => note ?? []);
}
