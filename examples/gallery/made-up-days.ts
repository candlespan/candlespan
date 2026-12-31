import type { Bar, Datafeed } from '@candlespan/core';

const DAY = 86_400_000;
const PAGE = 300;

/** Made-up days of one share from 2010 until today, without weekends. The same prices each time. */
function madeUpDays(): Bar[] {
  const bars: Bar[] = [];
  let [seed, close] = [11, 40];
  const random = () => {
    seed = (seed * 16_807) % 2_147_483_647;
    return seed / 2_147_483_647 - 0.5;
  };
  for (let time = Date.UTC(2010, 0, 4); time <= Date.now(); time += DAY) {
    const weekday = new Date(time).getUTCDay();
    if (weekday === 0 || weekday === 6) {
      continue;
    }
    const open = close;
    close = Math.max(1, Math.round(open * (1 + random() / 25) * 100) / 100);
    const [low, high] = [Math.min(open, close) * 0.995, Math.max(open, close) * 1.005];
    bars.push({ time, open, high, low, close, volume: Math.round(1e6 * (1 + random())) });
  }
  return bars;
}

const days = madeUpDays();

/** Gives the days in pages, newest first, as a server does. The chart asks for older ones when it needs them. */
export const datafeed: Datafeed = {
  resolveSymbol: async (symbol) => ({
    id: symbol,
    name: symbol,
    tickSize: 0.01,
    timezone: 'America/New_York',
    intervals: ['1D'],
  }),
  getBars: async ({ before = Infinity }) => days.filter(({ time }) => time < before).slice(-PAGE),
  subscribeBars: () => () => {},
};
