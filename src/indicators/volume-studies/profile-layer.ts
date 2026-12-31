import { sameJson } from '../../json.ts';
import { legendRows } from '../../legend-rows.ts';
import type { Frame, LegendRow, Painter } from '../../module-types.ts';
import { isSameAt } from '../../same-bar.ts';
import type { Bar } from '../../types.ts';
import type { ActiveItem } from '../active-list.ts';
import { shownText } from '../later-row.ts';
import { isPicked } from './definitions.ts';
import { paintProfile, type ProfileLook } from './paint.ts';
import { countRows, profileOf } from './profile.ts';
import type { Place } from './picked.ts';
import { RangeMarks, type MarkedRange } from './range-marks.ts';
import type { Data, Problem, Range, Ranges } from './ranges.ts';
import { plainRow, type Around } from './row.ts';
import type { StudyLayer } from './study-layer.ts';
import { texts } from './texts.ts';
import type { Profile, ProfileValues } from './types.ts';

interface Counted extends Range {
  /** When its first bar opened. */
  readonly time: number;
  /** The symbol, its tick and the interval. */
  readonly of: string;
  readonly bars: readonly Bar[];
  readonly inputs: ActiveItem['inputs'];
  readonly profile: Profile | null;
  /** Of the details that it was counted with. */
  readonly version: number;
}

const hasSameBars = (one: Counted, bars: readonly Bar[], { from, to }: Range): boolean => {
  if (one.bars === bars && one.from === from) {
    return one.to === to;
  }
  if (one.to - one.from !== to - from) {
    return false;
  }
  // The newest first: mostly that is the one that has another price.
  for (let i = to; i >= from; i--) {
    if (!isSameAt(one.bars, one.from + i - from, bars, i)) {
      return false;
    }
  }
  return true;
};

/** The volume by price of some bars, or of several parts of them. */
export class ProfileLayer implements StudyLayer {
  readonly order = 'below';
  readonly legend = legendRows((index) => this.row(index));
  private item: ActiveItem;
  private readonly around: Around;
  private readonly ranges: Ranges;
  readonly above: RangeMarks | undefined;
  private data: Data | null = null;
  private frame: Frame | null = null;
  private problem: Problem | undefined;
  private counted: readonly Counted[] = [];
  private cut: Range | undefined;

  constructor(item: ActiveItem, ranges: Ranges, around: Around) {
    this.item = item;
    this.ranges = ranges;
    this.around = around;
    if (isPicked(item.entry.id)) {
      this.above = new RangeMarks(around, () => this.marked());
    }
  }

  get history(): number {
    return this.item.entry.hidden ? 0 : this.ranges.history;
  }

  /** From a bar that a trader has picked. */
  needsBefore(time: number): boolean {
    return ((this.item.entry as Place).from ?? Infinity) < time;
  }

  /** The same one with other inputs, or hidden. */
  follow(item: ActiveItem): void {
    this.item = item;
    if (item.entry.hidden) {
      this.forget();
    }
  }

  /** The chart goes to another symbol or interval. */
  leave(): void {
    this.data = this.frame = null;
    this.forget();
  }

  update(data: Data): void {
    this.data = data;
  }

  draw(painter: Painter, frame: Frame): void {
    const { item, data } = this;
    this.around.drawn(frame);
    this.frame = frame;
    if (!data || item.entry.hidden) {
      return;
    }
    const { ranges, cut, problem } = this.ranges.find(data, frame, item.entry as Place);
    this.problem = problem;
    this.cut = cut;
    this.count(data, ranges);
    const { barWidth, width, x } = frame;
    for (const { from, to, profile } of this.counted) {
      if (!profile) {
        continue;
      }
      const span =
        item.entry.id === 'visible'
          ? { left: 0, right: width }
          : { left: Math.max(0, x(from) - barWidth / 2), right: Math.min(width, x(to) + barWidth / 2) };
      paintProfile(painter, frame, profile, span, item.inputs as unknown as ProfileLook, data.symbol.tickSize);
    }
  }

  /** Counting 100,000 bars takes some milliseconds, so what has other bars is counted from the start. */
  private count(data: Data, ranges: readonly Range[]): void {
    const { bars, symbol, interval } = data;
    const { inputs, key, entry } = this.item;
    const { details } = this.around;
    const { version } = details;
    details.want(key, data, ranges);
    const detailOf = details.isOn ? (i: number) => details.of(bars, i) : undefined;
    const before = this.counted;
    const of = JSON.stringify([symbol.id, symbol.tickSize, interval]);
    let next = 0;
    this.counted = ranges.map(({ from, to }) => {
      const { time } = bars[from]!;
      // Both go from the left to the right.
      while (next < before.length && before[next]!.time < time) {
        next++;
      }
      const same = before[next];
      if (
        same?.time === time &&
        same.version === version &&
        same.of === of &&
        hasSameBars(same, bars, { from, to }) &&
        (same.inputs === inputs || sameJson(same.inputs, inputs))
      ) {
        return { ...same, bars, from, to, inputs };
      }
      const rows = countRows(bars, from, to, symbol.tickSize, inputs.rows as number, detailOf);
      const open = to === bars.length - 1 && bars[to]!.closed !== true;
      const profile = rows && {
        from: bars[from]!.time,
        to: bars[to]!.time,
        ...profileOf(rows, symbol.tickSize, inputs.area as number),
        open,
      };
      return { time, of, bars, from, to, inputs, profile, version };
    });
    if (
      this.counted.length === before.length &&
      this.counted.every(({ profile }, i) => profile === before[i]!.profile)
    ) {
      return;
    }
    const profiles = this.counted.flatMap(({ profile }) => profile ?? []);
    this.around.shown(
      key,
      profiles.length ? { id: entry.id as ProfileValues['id'], symbolId: symbol.id, interval, profiles } : null,
    );
  }

  private marked(): MarkedRange | null {
    const { item, frame, counted } = this;
    const high = counted[0]?.profile?.rows.at(-1)?.high;
    return frame && high !== undefined ? { item, frame, range: counted[0]!, high } : null;
  }

  isEstimateAt(index: number): boolean {
    const { item, problem, around } = this;
    const profile = this.at(index)?.profile;
    return (
      !problem && !item.entry.hidden && !around.picking(item.key) && !!profile?.point && profile.byPrice < profile.bars
    );
  }

  /** The one that a trader reads at this bar. */
  private at(index: number): Counted | undefined {
    const { counted, cut, frame } = this;
    const own = counted.find(({ from, to }) => index >= from && index <= to);
    // The numbers of one day must not stand beside a bar of another one that is in view.
    if (own || (cut && frame && index >= frame.from && index <= frame.to)) {
      return own;
    }
    return counted.at(-1);
  }

  private forget(): void {
    this.counted = [];
    this.cut = undefined;
    this.around.details.forget(this.item.key);
    this.problem = undefined;
    this.around.shown(this.item.key, null);
  }

  private row(index: number): LegendRow {
    const { item, around, data } = this;
    const { row, isDone } = plainRow(item, around, this.problem);
    if (isDone) {
      return row;
    }
    const { text, format } = around;
    const profile = this.at(index)?.profile;
    if (this.cut && !profile) {
      return { ...row, note: { text: shownText(text, { text: texts.notLoaded }), kind: 'quiet' } };
    }
    if (!data || !profile) {
      return row;
    }
    const { point, area, covered, byPrice, bars, total } = profile;
    // A part of the volume looks like all of it, so this is said in any case.
    if (covered && covered < bars) {
      return {
        ...row,
        always: true,
        note: { text: text('volume of {count} of {all} bars', { count: covered, all: bars }), kind: 'quiet' },
      };
    }
    if (!total || !point || !area) {
      return { ...row, note: { text: text('no volume'), kind: 'quiet' } };
    }
    const color = around.state().theme.text;
    return {
      ...row,
      values: [
        {
          text:
            point.low === point.high
              ? text('POC {price}', { price: format(point.low) })
              : text('POC {low} to {high}', { low: format(point.low), high: format(point.high) }),
          color,
        },
        { text: text('VA {low} to {high}', { low: format(area.low), high: format(area.high) }), color, extra: true },
      ],
      ...(byPrice < bars &&
        around.saysEstimate(item.key, index) && { note: { text: text('estimated'), kind: 'quiet' } }),
    };
  }
}
