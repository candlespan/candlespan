// Without imports of Node, because a page of the browser tests loads it too.
import type { LaterAnswer, LaterIndicator, LaterRequest } from '../../src/indicators/later.ts';
import type { Bar } from '../../src/types.ts';

export interface FakeCall {
  readonly request: LaterRequest;
  readonly signal: AbortSignal;
  answer(answer?: unknown): void;
  fail(reason: unknown): void;
}

/**
 * At bar i the sum of the last `length` closes, each times its place in the window, plus a thousandth of their volumes, plus 0.5 if
 * bar i is closed. So a wrong bar, a wrong place, a missing `closed` each give another number. warmup: length - 1.
 */
export function windowSum({ bars, inputs, known = 0 }: Pick<LaterRequest, 'bars' | 'inputs' | 'known'>): LaterAnswer {
  const length = inputs.length as number;
  const isClosed = (bar: Bar & { closed?: boolean | undefined }, i: number) =>
    bar.closed === true || i < bars.length - 1;
  const value = bars.slice(known).map((bar, i) => {
    const window = bars.slice(Math.max(0, known + i + 1 - length), known + i + 1);
    // Places are counted from 1, or the oldest close would not count.
    const sum = window.reduce((sum, { close, volume = 0 }, place) => sum + close * (place + 1) + volume / 1000, 0);
    return sum + (isClosed(bar, known + i) ? 0.5 : 0);
  });
  return { type: 'values', values: { value }, from: known, warmup: length - 1 };
}

/** A study whose answers come when the test says so. `answer()` without an argument gives `windowSum` of its request. */
export function fakeLater(changes?: Partial<LaterIndicator>): {
  readonly study: LaterIndicator;
  readonly calls: FakeCall[];
} {
  const calls: FakeCall[] = [];
  const study: LaterIndicator = {
    id: 'flow',
    name: 'Order flow',
    inputs: {
      length: { type: 'integer', label: 'Length', default: 3, min: 1, max: 500 },
      color: { type: 'color', label: 'Color', default: '#3b82f6' },
      width: { type: 'number', label: 'Line width', default: 1.5, min: 0.5, max: 10 },
    },
    pane: 'own',
    plots: { value: { type: 'line', color: 'color', width: 'width' } },
    runs: 'price',
    run: (request, signal) =>
      new Promise((resolve, reject) => {
        calls.push({
          request,
          signal,
          answer: (answer = windowSum(request)) => resolve(answer as LaterAnswer),
          fail: reject,
        });
      }),
    ...changes,
  };
  return { study, calls };
}
