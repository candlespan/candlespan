import { firstChange } from '../run/again.ts';
import { calendarOf, type Calendar } from '../run/calendar.ts';
import type { Lists } from '../run/row.ts';
import { scriptBar, type ScriptBar } from '../run/script-bar.ts';
import type { RunOrder } from '../scripts/messages.ts';

/** So many answers are kept, each of its own inputs. */
const MOST_ANSWERS = 4;

/** The bars of one series, and the last answers over them. */
export class Series {
  private bars: readonly ScriptBar[] = [];
  private calendar: Calendar | undefined;
  /** `below`: the bars before it were closed then, and are the same now. The answer that was used last stands at the end. */
  private readonly answers = new Map<string, { readonly values: Lists; below: number }>();

  get length(): number {
    return this.bars.length;
  }

  /** Takes the bars from `from` on, and gives all of them. */
  take({
    from,
    columns,
    closed,
    market,
  }: Pick<RunOrder, 'from' | 'columns' | 'closed' | 'market'>): readonly ScriptBar[] {
    const [time, open, high, low, close, volume] = columns as [
      Float64Array,
      Float64Array,
      Float64Array,
      Float64Array,
      Float64Array,
      Float64Array,
    ];
    const last = time.length - 1;
    if (from === 0) {
      this.calendar = undefined;
    }
    const calendar = (this.calendar ??= calendarOf(market.timezone, market.interval));
    const added = Array.from(time, (at, i) => {
      const before = i ? time[i - 1]! : (this.bars[from - 1]?.time ?? NaN);
      return scriptBar(
        at,
        open[i]!,
        high[i]!,
        low[i]!,
        close[i]!,
        volume[i]!,
        i < last || closed,
        calendar(at, before),
      );
    });
    this.bars = [...this.bars.slice(0, from), ...added];
    if (from === 0) {
      this.answers.clear();
    }
    for (const answer of this.answers.values()) {
      answer.below = Math.min(answer.below, from);
    }
    return this.bars;
  }

  /** Keeps an answer. False if it differs from the last one under the same key at a bar that was closed then and is the same now. */
  same(key: string, values: Lists): boolean {
    const before = this.answers.get(key);
    this.answers.delete(key);
    this.answers.set(key, { values, below: this.bars.filter(({ closed }) => closed).length });
    if (this.answers.size > MOST_ANSWERS) {
      this.answers.delete(this.answers.keys().next().value!);
    }
    return !before || firstChange(before.values, values, before.below) < 0;
  }
}
