import { LONGEST, type MarketTimes } from './days.ts';
import type { MarketPhase, MarketState, MarketStatus } from './types.ts';

export interface Known {
  /** Null: nobody has told the hours. */
  readonly times: MarketTimes | null;
  /** Undefined: the source has not said that it would tell a halt. */
  readonly status: MarketStatus | null | undefined;
  /** Whether the answer is not old and its connection not lost. */
  readonly isFresh: boolean;
  /** The same for the status alone, which can have been told without an answer. */
  readonly isStatusFresh: boolean;
  /** Whether the source has told the hours, and not only the datafeed. */
  readonly isSure: boolean;
}

const RUNNING = { main: 'open', before: 'before', after: 'after', night: 'night' } as const satisfies Record<
  MarketPhase,
  MarketState['is']
>;

const lasts = (end: number, time: number) => end - time <= LONGEST;

/** The one place where all that is known becomes "open" or "closed". What the source says about now counts more than its hours. */
export function stateAt(time: number, known: Known): MarketState {
  const { times, status, isFresh, isStatusFresh, isSure } = known;
  if (status && status.state !== 'open') {
    const { state, reason = null, back } = status;
    const next =
      back !== undefined && back > time
        ? ({ what: 'back', phase: null, time: back, certain: isStatusFresh } as const)
        : null;
    return { is: state, certain: isStatusFresh, reason, next, opens: null };
  }
  if (status && status.until > time) {
    const { closes, reason = null } = status;
    const byHours = times?.next(time, 'main');
    const isOn = byHours && byHours.start <= time && lasts(byHours.end, time);
    const end =
      closes !== undefined
        ? { time: closes, certain: isStatusFresh }
        : isOn
          ? { time: byHours.end, certain: isFresh && times!.on(byHours.day).certain }
          : null;
    return {
      is: 'open',
      certain: isStatusFresh,
      reason,
      next: end && end.time > time ? { what: 'ends', phase: 'main', ...end } : null,
      opens: null,
    };
  }
  if (!times) {
    return { is: 'unknown', certain: false, reason: null, next: null, opens: null };
  }

  const next = times.next(time);
  const isDaySure = next !== null && times.on(next.day).certain;
  const main = times.next(time, 'main');
  const opens = main && main.start > time ? { time: main.start, certain: times.on(main.day).certain } : null;
  if (next && next.start <= time) {
    return {
      is: RUNNING[next.phase],
      // "Open" needs all of it: hours and holidays that are told, a word about halts, and that both are of now.
      certain: isDaySure && isFresh && status === null,
      reason: null,
      next: lasts(next.end, time) ? { what: 'ends', phase: next.phase, time: next.end, certain: isDaySure } : null,
      opens,
    };
  }
  const begins = next && ({ what: 'begins', phase: next.phase, time: next.start, certain: isDaySure } as const);
  // Between two main sessions of one day.
  const isBreak =
    next?.phase === 'main' && times.on(next.day).sessions.some(({ phase, end }) => phase === 'main' && end <= time);
  if (isBreak) {
    return { is: 'break', certain: isDaySure, reason: null, next: begins, opens };
  }
  return { is: 'closed', certain: isSure, reason: times.nameAt(time), next: begins, opens };
}
