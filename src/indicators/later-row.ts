import type { LegendRow, ModuleChart } from '../module-types.ts';
import type { ShownText } from './later.ts';
import type { LaterReading } from './values-later.ts';

/** What the row of a study says besides its title. */
export interface RowSays {
  /** One per bar, of the same moment as the rest. */
  readonly values: LaterReading['values'];
  /** The bar whose values it shows, -1 for dashes. */
  readonly at: number;
  readonly late: boolean;
  readonly note: LegendRow['note'];
  /** Whether it is there also without a legend: something is not as it should be. */
  readonly always: boolean;
  readonly press: LaterReading['press'];
}

/** Characters of a text that comes from a study. */
const LONGEST = 200;

/** What a study says, in the language of the chart and not without end. */
export function shownText(text: ModuleChart['text'], shown: ShownText): string {
  const whole = text(shown.text, shown.values);
  return whole.length > LONGEST ? `${whole.slice(0, LONGEST - 1)}…` : whole;
}

/** `index`: the bar that the legend is about. `last`: the newest one. */
export function laterRow(
  { values, says, newest, look, press, changed }: LaterReading,
  index: number,
  last: number,
  runs: 'close' | 'price',
  text: ModuleChart['text'],
): RowSays {
  // The open bar has no value then, but the last closed one has.
  const isBefore = runs === 'close' && index === last && newest !== last;
  const hasClose = newest >= 0 && (look === 'full' || look === 'late');
  const at = !isBefore ? index : hasClose ? newest : -1;
  const row = { values, at, late: look === 'late' && at >= 0 && at === newest, press };

  const error = (text: string): RowSays => ({ ...row, note: { text, kind: 'error' }, always: true });
  if (says.is === 'too much') {
    return error(text('needs more history than this page allows'));
  }
  if (says.is === 'problem') {
    return error(shownText(text, says.text));
  }
  if (says.is === 'failed') {
    return error(text('gave no usable answer'));
  }
  const isClose = isBefore && hasClose && look === 'full';
  const quiet = [
    look === 'too slow' && text('too slow for every price'),
    says.is === 'note' && shownText(text, says.text),
    changed && text('values have changed with older bars'),
    isClose && text('at the last close'),
    says.is === 'calculating' && text('calculating'),
    says.is === 'loading older' && text('loading older bars'),
  ].filter((each) => each !== false);
  // That it is of the last close is as it should be.
  const always = quiet.length > Number(isClose);
  return { ...row, note: quiet.length ? { text: quiet.join(', '), kind: 'quiet' } : undefined, always };
}
