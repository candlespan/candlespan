import type { Frame, Hit, Hold, LegendRow, ModuleChart, PointerAt } from '../../module-types.ts';
import type { ShownText } from '../../text.ts';
import type { ChartState, Interval } from '../../types.ts';
import type { ActiveItem } from '../active-list.ts';
import { shownText } from '../later-row.ts';
import type { Details } from './details.ts';
import type { Problem, Range } from './ranges.ts';
import type { StudyValues } from './types.ts';

/** What a study needs of its chart. */
export interface Around extends Pick<ModuleChart, 'text'> {
  readonly details: Details;
  format(price: number): string;
  state(): ChartState;
  /** As the time axis writes it. */
  dateOf(time: number, interval: Interval | undefined): string;
  /** The buttons of its row. `isGone`: with the one that picks its bars again in sight. */
  actions(item: ActiveItem, title: string, isGone?: boolean): LegendRow['actions'];
  goTo(time: number): void;
  /** With each picture. */
  drawn(frame: Frame): void;
  isSelected(key: string): boolean;
  /** What a press on it does, and how it is called. Null: it cannot be changed. */
  gripOf(item: ActiveItem): Omit<Hit, 'distance' | 'drag'> | null;
  hold(item: ActiveItem, range: Range, grip: 'from' | 'to' | 'both', at: PointerAt): Hold;
  /** What a trader has to do now, while its bars are picked. */
  picking(key: string): { readonly says: ShownText; cancel(): void } | null;
  /** Whether its row says that the numbers at this bar are estimates. One does it for all. */
  saysEstimate(key: string, index: number): boolean;
  /** After a picture that has other values. */
  shown(key: string, values: StudyValues | null): void;
}

/** Its row without values. `isDone`: there are none, and the row says why. */
export function plainRow(
  item: ActiveItem,
  around: Around,
  problem: Problem | undefined,
): { readonly row: LegendRow; readonly isDone: boolean } {
  const { text } = around;
  const { key, entry, indicator } = item;
  const label = text(indicator.name);
  const picking = around.picking(key);
  if (picking) {
    const { says, cancel } = picking;
    return {
      row: {
        key,
        label,
        values: [],
        always: true,
        note: { text: shownText(text, says), kind: 'quiet' },
        actions: [{ icon: 'undo', label: text('Cancel'), run: cancel }],
      },
      isDone: true,
    };
  }
  const actions = around.actions(item, label, problem?.isGone);
  const row = { key, label, values: [], actions };
  if (entry.hidden) {
    return { row: { ...row, note: { text: text('hidden'), kind: 'quiet' } }, isDone: true };
  }
  if (!problem) {
    return { row, isDone: false };
  }
  const { date: from, interval, isFar } = problem;
  const own = (entry as { interval?: Interval }).interval;
  const values = { ...(from !== undefined && { date: around.dateOf(from, own) }), ...(interval && { interval }) };
  const goTo =
    isFar &&
    from !== undefined &&
    ({ icon: 'again', label: text('Go to {date}', values), run: () => around.goTo(from) } as const);
  return {
    row: {
      ...row,
      always: true,
      note: { text: shownText(text, { text: problem.text, values }), kind: 'quiet' },
      actions: [...(goTo ? [goTo] : []), ...(actions ?? [])],
    },
    isDone: true,
  };
}
