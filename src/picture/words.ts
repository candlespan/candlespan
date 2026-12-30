import { formatTime, zoneName } from '../scale/time-labels.ts';
import type { ChartState } from '../types.ts';

type About = Pick<ChartState, 'symbol' | 'interval' | 'timezone' | 'language' | 'info'>;

const nameOf = ({ info, symbol }: About) => info?.name ?? symbol;

/** 'ACME · 1h · Dec 27, 2026, 14:03 UTC': when the picture was made, because its prices are those of that moment. */
export const captionOf = (state: About, now: number): string => {
  const {
    interval,
    language: { locale },
  } = state;
  const timezone = state.timezone ?? 'UTC';
  return `${nameOf(state)} · ${interval} · ${formatTime(now, '1m', timezone, locale)} ${zoneName(now, '1m', timezone, locale)}`;
};

/** 'ACME-1h-2026-12-27-1403.png', without what a file system does not take. */
export function fileName(state: About, now: number): string {
  const at = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      ...{
        timeZone: state.timezone ?? 'UTC',
        hourCycle: 'h23',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      },
    })
      .formatToParts(now)
      .map(({ type, value }) => [type, value]),
  );
  const name = nameOf(state)
    .replace(/[^\p{L}\p{N}._-]+/gu, '-')
    .replace(/^[-.]+|-+$/g, '');
  return `${[name, state.interval, at.year, at.month, at.day, `${at.hour}${at.minute}`].filter(Boolean).join('-')}.png`;
}
