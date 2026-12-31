import { legendRows } from '../legend-rows.ts';
import type { Layer, LegendRow, ModuleChart } from '../module-types.ts';
import type { WaitingItem } from './active-list.ts';
import { shownText } from './later-row.ts';

type Text = ModuleChart['text'];

/** Quiet: it says the same at every start, or comes by itself. */
export function noteOf({ why, says }: Pick<WaitingItem, 'why' | 'says'>, text: Text): NonNullable<LegendRow['note']> {
  const reason = says && shownText(text, says);
  if (why === 'not loaded') {
    return { text: reason ? text('not loaded: {reason}', { reason }) : text('not loaded'), kind: 'error' };
  }
  if (why === 'unfinished') {
    return { text: reason!, kind: 'error' };
  }
  if (why === 'missing' || why === 'denied') {
    return { text: reason!, kind: 'quiet' };
  }
  if (why === 'loading') {
    return { text: text('loading'), kind: 'quiet' };
  }
  return {
    text: why === 'unknown' ? text('not available here') : text('its settings do not fit any more'),
    kind: 'quiet',
  };
}

/** The row of an entry that cannot be shown now. It draws nothing, and is there also without a legend. */
export function waitingLayer(
  item: WaitingItem,
  text: Text,
  {
    canRemove,
    remove,
    reload,
    editor,
  }: { canRemove(): boolean; remove(): void; reload(): void; editor(): (() => void) | undefined },
): Layer {
  const { entry, name, why } = item;
  return {
    range: () => null,
    draw() {},
    legend: legendRows(() => {
      const label = name === null ? entry.id : text(name);
      const actions: NonNullable<LegendRow['actions']>[number][] = [];
      if (why === 'not loaded') {
        actions.push({ icon: 'again', label: text('Try again: {indicator}', { indicator: label }), run: reload });
      }
      const show = why === 'unfinished' ? editor() : undefined;
      if (show) {
        actions.push({ icon: 'edit', label: text('Edit {indicator}', { indicator: label }), run: show });
      }
      if (why !== 'loading' && canRemove()) {
        actions.push({ icon: 'remove', label: text('Remove {indicator}', { indicator: label }), run: remove });
      }
      return {
        key: entry.id,
        note: noteOf(item, text),
        label,
        values: [],
        always: true,
        actions,
      };
    }),
  };
}
