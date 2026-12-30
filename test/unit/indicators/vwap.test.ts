import { describe, expect, test } from 'vitest';
import { vwap } from '../../../src/indicators.ts';
import type { About } from '../../../src/indicators/define.ts';
import type { Bar, Interval, TradingHours } from '../../../src/types.ts';
import { about } from '../../helpers/indicator-chart.ts';

const look = { color: '#000000', width: 1 };

const market = (
  interval: Interval,
  { hours, timezone = 'UTC', complete = true }: { hours?: TradingHours; timezone?: string; complete?: boolean } = {},
): About => {
  const { symbol } = about();
  return { complete, interval, symbol: { ...symbol, timezone, hours } };
};

/** Bars with this typical price and this volume. */
const bars = (...all: [time: string, price: number, volume?: number][]): Bar[] =>
  all.map(([time, price, volume]) => ({
    time: Date.parse(`${time}Z`),
    open: price,
    high: price + 1,
    low: price - 1,
    close: price,
    ...(volume !== undefined && { volume }),
  }));

const valuesOf = (list: Bar[], where: About) => Array.from(vwap.calculate(list, look, where).value! as number[]);

describe('VWAP', () => {
  test('is the money by the volume since midnight at the exchange, not of UTC', () => {
    const list = bars(
      ['2026-01-05T04:00', 100, 5],
      ['2026-01-05T05:00', 10, 1],
      ['2026-01-05T06:00', 20, 3],
      ['2026-01-06T05:00', 7, 2],
    );
    // New York is 5 hours behind. (10 + 60) / 4
    expect(valuesOf(list, market('1h', { timezone: 'America/New_York' }))).toEqual([100, 10, 17.5, 7]);
  });

  test('the typical price counts high, low and close', () => {
    expect(valuesOf([{ time: 0, open: 1, high: 9, low: 3, close: 6.6, volume: 2 }], market('1h'))[0]).toBeCloseTo(
      6.2,
      12,
    );
  });

  const hours: TradingHours = { week: { mon: ['09:30-12:00', '13:00-16:00'], tue: ['09:30-16:00'] } };

  test('with hours it begins at the opening, goes on over the break and after the close', () => {
    const list = bars(
      ['2026-01-05T09:00', 50, 1],
      ['2026-01-05T09:30', 10, 1],
      ['2026-01-05T13:00', 20, 1],
      ['2026-01-05T18:00', 30, 1],
      ['2026-01-06T09:00', 40, 1],
      ['2026-01-06T09:30', 5, 1],
    );
    expect(valuesOf(list, market('30m', { hours }))).toEqual([50, 10, 15, 20, 25, 5]);
  });

  test('a bar that has the opening in it begins the day', () => {
    const list = bars(['2026-01-05T15:00', 50, 1], ['2026-01-06T09:00', 10, 1], ['2026-01-06T10:00', 20, 1]);
    expect(valuesOf(list, market('1h', { hours }))).toEqual([50, 10, 15]);
  });

  test('a session that begins the evening before belongs to its trading day', () => {
    const night: TradingHours = { week: { mon: ['18:00-17:00'], tue: ['18:00-17:00'] } };
    const list = bars(['2026-01-04T18:00', 10, 1], ['2026-01-05T10:00', 20, 1], ['2026-01-05T18:00', 30, 1]);
    expect(valuesOf(list, market('1h', { hours: night }))).toEqual([10, 15, 30]);
  });

  test('the first day is a gap while older bars exist', () => {
    const list = bars(['2026-01-05T10:00', 10, 1], ['2026-01-06T00:00', 20, 1]);
    expect(valuesOf(list, market('1h', { complete: false }))).toEqual([NaN, 20]);
    // The first bar that is loaded opens the day.
    expect(valuesOf(list.slice(1), market('1h', { complete: false }))).toEqual([20]);
  });

  test('after a bar without a volume there is no value until the next day', () => {
    const list = bars(
      ['2026-01-05T10:00', 10, 1],
      ['2026-01-05T11:00', 20],
      ['2026-01-05T12:00', 20, 1],
      ['2026-01-06T00:00', 30, 1],
    );
    expect(valuesOf(list, market('1h'))).toEqual([10, NaN, NaN, 30]);
    expect(() => valuesOf(bars(['2026-01-05T10:00', 10]), market('1h'))).toThrow('needs the volume');
  });

  test('nothing traded yet: no value, and then it begins', () => {
    expect(valuesOf(bars(['2026-01-05T00:00', 10, 0], ['2026-01-05T01:00', 20, 2]), market('1h'))).toEqual([NaN, 20]);
  });

  test('from a day on each bar has its own', () => {
    expect(
      valuesOf(bars(['2026-01-05T00:00', 10, 4], ['2026-01-06T00:00', 20, 2]), market('1D', { complete: false })),
    ).toEqual([10, 20]);
  });

  test('asks for the bars of a trading day', () => {
    const bars = (interval: Interval, hours?: TradingHours) => vwap.warmup(look, market(interval, { hours }));
    expect([bars('1m'), bars('1m', '24/7'), bars('1m', hours), bars('1h', hours), bars('1D')]).toEqual([
      1440, 1440, 390, 7, 0,
    ]);
  });
});
