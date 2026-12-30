import type { ChartEvent } from '../../src/events/types.ts';

/** Events of AAPL, each with an id of its own by its time. A test names what it is about. */
export const trade = (time: number | string, more: Partial<ChartEvent<'trade'>> = {}): ChartEvent<'trade'> => {
  const at = typeof time === 'string' ? Date.parse(time) : time;
  return {
    symbolId: 'AAPL',
    id: `trade-${at}`,
    kind: 'trade',
    side: 'buy',
    time: at,
    price: 102.5,
    quantity: { units: 3, unit: 'shares' },
    ...more,
  };
};

export const news = (time: number | string, more: Partial<ChartEvent<'news'>> = {}): ChartEvent<'news'> => ({
  symbolId: 'AAPL',
  id: `news-${time}`,
  kind: 'news',
  time,
  title: 'A headline',
  ...more,
});

export const dividend = (
  time: number | string,
  more: Partial<ChartEvent<'dividend'>> = {},
): ChartEvent<'dividend'> => ({
  symbolId: 'AAPL',
  id: `dividend-${time}`,
  kind: 'dividend',
  time,
  amount: 0.6,
  currency: 'USD',
  ...more,
});
