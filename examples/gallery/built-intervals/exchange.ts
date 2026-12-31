import type { Bar, Datafeed, Interval, LiveHandlers } from '@candlespan/core';

const [MINUTE, HOUR, DAY] = [60_000, 3_600_000, 86_400_000];
const [OPENS, CLOSES] = [9.5 * HOUR, 16 * HOUR];
// This made-up exchange lies where it is past 13:00 now, so it is open when you come, and closes if you stay.
const AHEAD = 13 - new Date().getUTCHours();
/** Midnight of the trading day, in the time of the exchange. */
const dayOf = (at: number) => Math.floor((at + AHEAD * HOUR) / DAY) * DAY;
const isOpen = (at: number) => at + AHEAD * HOUR >= dayOf(at) + OPENS && at + AHEAD * HOUR < dayOf(at) + CLOSES;

const [minutes, days]: [Bar[], Bar[]] = [[], []];
const listeners = new Map<LiveHandlers, Interval>();
const barsOf = (interval: Interval) => (interval === '1D' ? days : minutes);

let [seed, price] = [11, 40];
function random(): number {
  seed = (seed * 16_807) % 2_147_483_647;
  return seed / 2_147_483_647;
}

function add(bars: Bar[], time: number, volume: number): void {
  const last = bars.at(-1);
  if (last?.time !== time) {
    bars.push({ time, open: price, high: price, low: price, close: price, volume });
  } else {
    bars[bars.length - 1] = {
      ...last,
      high: Math.max(last.high, price),
      low: Math.min(last.low, price),
      close: price,
      volume: last.volume! + volume,
    };
  }
}
/** Somebody buys. Both bars get the same trade, so a day is what its minutes are together. */
function trade(at: number, move: number, hasMinutes = true): void {
  price = Math.max(1, Math.round(price * (1 + (random() - 0.5) * move) * 100) / 100);
  const volume = Math.ceil(random() * 90);
  if (hasMinutes) {
    add(minutes, Math.floor(at / MINUTE) * MINUTE, volume);
  }
  add(days, dayOf(at), volume);
}

// The same prices each time. As on many servers the days go back further than the minutes: 1,500 of them, and 250 with minutes.
const today = dayOf(Date.now());
for (let day = today - 1500 * DAY; day <= today; day += DAY) {
  const hasMinutes = day > today - 250 * DAY;
  const [step, move] = hasMinutes ? [MINUTE / 3, 0.0025] : [HOUR / 2, 0.02];
  const [from, to] = [OPENS, CLOSES].map((time) => day + time - AHEAD * HOUR) as [number, number];
  for (let at = from; at < to && at <= Date.now(); at += step) {
    trade(at, move, hasMinutes);
  }
}
setInterval(() => {
  if (!isOpen(Date.now())) {
    return;
  }
  trade(Date.now(), 0.001);
  for (const [{ onBar }, interval] of listeners) {
    onBar(barsOf(interval).at(-1)!);
  }
}, 500);

/** Another volume for a minute that is over, as when a trade is reported late. The minute takes the place of the one before. */
export function correct(time: number, volume: number): void {
  const i = minutes.findIndex((bar) => bar.time === time);
  const day = days.findIndex((bar) => bar.time === dayOf(time));
  days[day] = { ...days[day]!, volume: days[day]!.volume! + volume - minutes[i]!.volume! };
  minutes[i] = { ...minutes[i]!, volume };
}

/** The last five minutes that were complete when you came. Little was traded, so their volumes are easy to add up. */
export const quiet = Math.floor(Date.now() / (5 * MINUTE)) * 5 * MINUTE - 5 * MINUTE;
for (const [i, volume] of [2, 3, 5, 7, 11].entries()) {
  correct(quiet + i * MINUTE, volume);
}

const session = ['09:30-16:00'];

/** Your server: it knows bars of a minute and of a day, and when the market is open. */
export const exchange: Datafeed = {
  resolveSymbol: async (symbol) => ({
    id: symbol,
    name: symbol,
    tickSize: 0.01,
    intervals: ['1m', '1D'],
    // These names count to the other side: Etc/GMT-2 is two hours ahead.
    timezone: `Etc/GMT${AHEAD > 0 ? '-' : '+'}${Math.abs(AHEAD)}`,
    // The first bar of each day begins at 09:30, and the last one ends at 16:00. `exceptions` would have the holidays.
    hours: {
      week: { mon: session, tue: session, wed: session, thu: session, fri: session, sat: session, sun: session },
      exceptions: {},
    },
  }),
  getBars: async ({ interval, before = Infinity, limit }) =>
    barsOf(interval)
      .filter(({ time }) => time < before)
      .slice(-limit),
  subscribeBars({ interval }, handlers) {
    listeners.set(handlers, interval);
    return () => listeners.delete(handlers);
  },
};
