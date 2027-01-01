import { LONGEST, DAY, type MarketTimes } from './days.ts';
import type { MarketNow, MarketSession } from './types.ts';
import { clockIn, dateOf, dayIn, phaseName, weekday, type Words } from './words.ts';

export interface HourRow {
  readonly label: string;
  /** '' for the head of a day whose sessions follow. */
  readonly value: string;
  /** The name of the day. */
  readonly detail: string;
  readonly isOn: boolean;
  readonly certain: boolean;
}

interface Span {
  readonly start: number;
  end: number;
}

const RUNNING = ['open', 'before', 'after', 'night'];

/**
 * The hours of seven days, on the clock of the chart. The day that is on, or the next one that trades, has a row for each session,
 * the others one for their main sessions. Those that touch are one, and a usual day off has none. Null: open around the clock.
 */
export function hourRows(
  { days, state }: Pick<MarketNow, 'days' | 'state'>,
  times: MarketTimes,
  now: number,
  zone: string,
  words: Words,
): HourRow[] | null {
  const { text } = words;
  const main = times.next(now, 'main');
  if (main && main.start <= now && main.end - now > LONGEST) {
    return null;
  }

  const today = dayIn(now, zone);
  const nameOf = (day: number) => (day === today ? text('Today') : dateOf(day, words));
  const isRunning = state !== null && RUNNING.includes(state.is);
  const isOn = ({ start, end }: Span) => isRunning && start <= now && now < end;
  /** `day`: the one that stands beside it already. */
  const range = ({ start, end }: Span, day: number) => {
    const [first, last] = [dayIn(start, zone), dayIn(end, zone)];
    // Midnight is the end of the day before it.
    const isMidnight = last === first + DAY && clockIn(end, zone) === '00:00';
    const until = isMidnight
      ? '24:00'
      : last === first
        ? clockIn(end, zone)
        : `${weekday(last, words)} ${clockIn(end, zone)}`;
    return `${first === day ? '' : `${weekday(first, words)} `}${clockIn(start, zone)} – ${until}`;
  };

  const rows: HourRow[] = [];
  let last: { span: Span; certain: boolean } | null = null; // the row before, which the next session can go on with
  const push = (row: Partial<HourRow> & Pick<HourRow, 'label'>) =>
    rows.push({ value: '', detail: '', isOn: false, certain: true, ...row });
  const finish = () => {
    if (!last) {
      return;
    }
    const { span, certain } = last;
    const day = dayIn(span.start, zone);
    push({ label: nameOf(day), value: range(span, day), isOn: isOn(span), certain });
    last = null;
  };

  const featured = days.find(({ sessions }) => sessions.some(({ end }) => end > now));
  for (const day of days) {
    const { isUsual } = times.on(day.day);
    const { sessions, name, certain } = day;
    const mains = sessions.filter(({ phase }) => phase === 'main');
    const detail = name ? text(name) : isUsual || !sessions.length ? '' : text('Other hours than usual');
    if (!mains.length && !(day === featured && sessions.length)) {
      if (isUsual && !name) {
        continue;
      }
      finish();
      push({ label: nameOf(day.day), value: text('Closed'), detail, certain });
    } else if (day === featured && (sessions.length > 1 || !mains.length)) {
      finish();
      push({ label: nameOf(day.day), detail, certain });
      const label = ({ phase }: MarketSession) => phaseName(phase, words);
      for (const session of sessions) {
        push({ label: label(session), value: range(session, day.day), isOn: isOn(session), certain });
      }
    } else if (mains.length > 1 || detail) {
      finish();
      const first = dayIn(mains[0]!.start, zone);
      push({
        label: nameOf(first),
        value: mains.map((span) => range(span, first)).join(', '),
        detail,
        isOn: mains.some(isOn),
        certain,
      });
    } else {
      const { start, end } = mains[0]!;
      if (last && last.span.end === start) {
        last.span.end = end;
        last.certain &&= certain;
        continue;
      }
      finish();
      last = { span: { start: rows.length ? start : beganAt(times, day.day, start), end }, certain };
    }
  }
  finish();
  return rows;
}

/** Where sessions that touch have begun, which can be before today. */
function beganAt(times: MarketTimes, day: number, start: number): number {
  for (let before = day - DAY; before >= day - LONGEST; before -= DAY) {
    const main = times
      .on(before)
      .sessions.filter(({ phase }) => phase === 'main')
      .at(-1);
    if (main?.end !== start) {
      break;
    }
    start = main.start;
  }
  return start;
}
