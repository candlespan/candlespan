import { parseInterval } from '../interval.ts';
import { OURS } from '../ours.ts';
import { translate, whole } from '../text.ts';
import type { Language } from '../types.ts';
import { LoadBack } from './load-back.ts';
import type { Others } from './others.ts';
import { pickedDay } from './picked-day.ts';
import type { Counted, CountInput, Picked, PickInput, RelativeRules, ScaleAbout } from './scale-in-use.ts';
import { formatBar, formatTime, pageTime } from './time-labels.ts';

/** Older ones that a picked day may cost. */
const PAGES = 5;

interface Loading extends Picked {
  readonly pages: LoadBack;
}

function pick(day: string, input: PickInput, before: Picked | null): Loading {
  const { pages } = (before as Loading | null) ?? { pages: new LoadBack() };
  const used = pages.follow(day, input.bars[0]?.time);
  const at = pickedDay(day, input);
  if (at === null) {
    return { at: used < PAGES ? 'loading' : 'missed', time: Infinity, pages };
  }
  return { at, time: input.bars[at]!.time, pages };
}

/** 'the week of Mar 9, 2026', and for everything else `formatBar`, or what the page writes at the crosshair. */
export function barText(time: number, { interval, timezone, language, config: { timeAxis } }: ScaleAbout): string {
  const date = whole(pageTime(timeAxis, time, () => formatBar(time, interval, timezone, language.locale)));
  return parseInterval(interval).unit === 'W' ? translate(language, 'the week of {date}', { date }) : date;
}

/** A base that moves with every bar that is scrolled is no news, one that is lost is. */
function note(
  { since: sinceWhen, none }: Relative,
  { labels, base, day }: Counted,
  about: ScaleAbout,
): ReturnType<RelativeRules['note']> {
  const {
    language,
    interval,
    chosen: { since },
  } = about;
  const parts: string[] = [];
  // It can be taken back while a drag still holds its scale.
  if (day && since) {
    const date = whole(formatTime(Date.parse(since), '1D', 'UTC', language.locale));
    if (day === 'loading') {
      parts.push(translate(language, 'Loading back to {date}', { date }));
    } else {
      parts.push(
        translate(language, '{date} is too far back for {interval}', { date, interval: translate(language, interval) }),
      );
    }
  }
  if (base) {
    const bar = barText(base.time, about);
    parts.push((labels === 'price' ? none : sinceWhen)(bar, language));
  }
  return parts.length ? { key: [labels, !base, day, since], label: parts.join(' · ') } : null;
}

/** What is different from one word of `PriceLabels` to another. */
export interface Relative extends Pick<RelativeRules, 'name' | 'axis'> {
  /** What the legend says about the bar at whose close it begins. */
  since(bar: string, language: Language): string;
  /** The same if nothing can be counted from it. */
  none(bar: string, language: Language): string;
}

/** For the main symbol, and for others if there are some. */
export function relativeRules(relative: Relative, others: Others | null = null): RelativeRules {
  const { name, axis } = relative;
  function count({ bars, visible, picked }: CountInput): Counted {
    const none: Counted = {
      labels: 'price',
      base: null,
      day: typeof picked === 'string' ? picked : null,
      factors: new Map(),
    };
    if (!visible) {
      return { ...none, labels: name };
    }
    if (picked === 'loading') {
      return none;
    }
    const day = typeof picked === 'number' ? picked : null;
    const { at, factors } = others?.begin(visible, day) ?? { at: day ?? visible.from };
    const { time, close } = bars[at]!;
    const base = { time, close };
    if (!(close > 0)) {
      return { ...none, base };
    }
    return { ...none, labels: name, base, ...(factors && { factors: factors(close) }) };
  }
  return Object.freeze<RelativeRules>({
    [OURS]: 'labels',
    name,
    axis,
    pick,
    count,
    with: (others) => relativeRules(relative, others),
    nearZero: (visible, lowest, { factors }) => others && others.nearZero(visible, lowest, factors),
    note: (counted, about) => note(relative, counted, about),
  });
}
