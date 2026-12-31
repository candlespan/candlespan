import type { AlertRow, Crossing } from '../../src/alerts/types.ts';

/** An alert of AAPL as a plain list has it. A test names what it is about. */
export const alertAt = (
  price: number,
  { when = 'reaches', ...more }: Partial<AlertRow> & { when?: Crossing } = {},
): AlertRow => ({ id: `at-${price}`, symbolId: 'AAPL', rule: { kind: 'price', price, when }, ...more });

/** Lets all promises go on that wait for nothing else. */
export const settle = async () => {
  for (let i = 0; i < 12; i++) {
    await Promise.resolve();
  }
};
