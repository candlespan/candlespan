import { vi } from 'vitest';
import type { InputValues } from '../../src/indicators/define.ts';
import type { LaterIndicator } from '../../src/indicators/later.ts';
import { ValuesLater } from '../../src/indicators/values-later.ts';
import type { Data } from '../../src/indicators/values-now.ts';
import type { Bar, SymbolInfo } from '../../src/types.ts';
import { fakeLater, windowSum } from './fake-later.ts';
import { barsOf } from './indicator-chart.ts';
import { FakeClock } from './fake-clock.ts';

export const SYMBOL: SymbolInfo = { id: 'AAPL', name: 'Apple', tickSize: 0.01, timezone: 'UTC', intervals: ['1m'] };
export const INPUTS: InputValues = { length: 3, color: '#3b82f6', width: 1.5 };

/** Promises settle, no time passes. */
export const settled = () => new Promise((resolve) => setTimeout(resolve));

/** Bars with these closes, one per minute, the first one at minute `at`. */
export const minutes = (closes: readonly number[], at = 0): readonly Bar[] =>
  Object.freeze(barsOf(closes).map((bar) => Object.freeze({ ...bar, time: bar.time + at * 60_000 })));

export const count = (length: number, from = 10) => Array.from({ length }, (_, i) => from + i);

/** What a fresh call would say for these bars. Hidden values are NaN when `complete` is false. */
export function fresh(bars: readonly Bar[], { complete = true, inputs = INPUTS } = {}): number[] {
  const answer = windowSum({ bars, inputs }) as unknown as { values: { value: number[] }; warmup: number };
  return answer.values.value.map((value, i) => (complete || i >= answer.warmup ? value : NaN));
}

/** Values that come later, with a study that answers when the test says so. */
export function laterValues(changes?: Partial<LaterIndicator>, inputs = INPUTS) {
  const { study, calls } = fakeLater(changes);
  const clock = new FakeClock();
  const redraw = vi.fn<() => void>();
  const report = vi.fn<(cause: unknown) => void>();
  const later = new ValuesLater(study, inputs, { clock, random: () => 0.5, redraw, report });
  let data: Data = { bars: minutes(count(5)), symbol: SYMBOL, complete: true, interval: '1m', waited: 0 };
  const update = (next: Partial<Data> = {}) => later.update((data = { ...data, waited: 0, ...next }));
  return {
    later,
    calls,
    clock,
    redraw,
    report,
    update,
    get bars() {
      return data.bars;
    },
    /** New closes, or the last one alone. */
    price: (close: number, more: Partial<Data> = {}) =>
      update({ bars: minutes([...data.bars.slice(0, -1).map((bar) => bar.close), close]), ...more }),
    values: () => {
      const { values } = later.read();
      return values && Array.from(values.value!);
    },
    /** The last call answers, and the next one that is due begins. */
    async answer(answer?: unknown): Promise<void> {
      calls.at(-1)!.answer(answer);
      await settled();
      clock.advance(0);
    },
    async fail(reason: unknown = new Error('down')): Promise<void> {
      calls.at(-1)!.fail(reason);
      await settled();
      clock.advance(0);
    },
    /** The first run has answered. */
    async begun(next?: Partial<Data>): Promise<void> {
      update(next);
      clock.advance(0);
      calls.at(-1)!.answer();
      await settled();
      clock.advance(0);
      redraw.mockClear();
    },
  };
}
