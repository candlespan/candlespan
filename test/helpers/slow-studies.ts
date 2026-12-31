// The formulas of docs/indicators.md once more, as slow and as plain as possible, bar by bar as somebody with a pencil
// does it. Imports nothing from src, so that no mistake is shared.
import type { Bar } from '../../src/types.ts';

type Series = number[];

const last = (bars: readonly Bar[], at: number, length: number) => bars.slice(at - length + 1, at + 1);
/** NaN until there are `needed` bars. */
const each = (bars: readonly Bar[], needed: number, value: (at: number) => number): Series =>
  bars.map((_, at) => (at + 1 < needed ? NaN : value(at)));
const sum = (values: readonly number[]) => values.reduce((all, value) => all + value, 0);

export function slowBands(bars: readonly Bar[], n: number, times: number): Record<string, Series> {
  const mean = (at: number) => sum(last(bars, at, n).map((bar) => bar.close)) / n;
  const spread = (at: number) => Math.sqrt(sum(last(bars, at, n).map((bar) => (bar.close - mean(at)) ** 2)) / n);
  return {
    middle: each(bars, n, mean),
    upper: each(bars, n, (at) => mean(at) + times * spread(at)),
    lower: each(bars, n, (at) => mean(at) - times * spread(at)),
  };
}

const weighted = (values: readonly number[]) =>
  sum(values.map((value, i) => value * (i + 1))) / sum(values.map((_, i) => i + 1));

export const slowWma = (bars: readonly Bar[], n: number): Series =>
  each(bars, n, (at) => weighted(last(bars, at, n).map((bar) => bar.close)));

export function slowHma(bars: readonly Bar[], n: number): Series {
  const half = n === 1 ? 1 : (n - (n % 2)) / 2;
  let root = 1;
  while ((root + 1) ** 2 <= n) {
    root++;
  }
  const quick = slowWma(bars, half);
  const slow = slowWma(bars, n);
  return each(bars, n + root - 1, (at) => {
    const values: Series = [];
    for (let back = root - 1; back >= 0; back--) {
      values.push(2 * quick[at - back]! - slow[at - back]!);
    }
    return weighted(values);
  });
}

/** An EMA as the sum of all values with their weights: the mean of the first n, and what came after it. */
function slowEmaOf(values: Series, n: number): Series {
  const first = values.findIndex((value) => !Number.isNaN(value));
  const keep = 1 - 2 / (n + 1);
  return values.map((_, at) => {
    if (first < 0 || at < first + n - 1) {
      return NaN;
    }
    let result = (keep ** (at - first - n + 1) * sum(values.slice(first, first + n))) / n;
    for (let i = first + n; i <= at; i++) {
      result += (1 - keep) * keep ** (at - i) * values[i]!;
    }
    return result;
  });
}

export function slowRepeated(bars: readonly Bar[], n: number): { dema: Series; tema: Series } {
  const one = slowEmaOf(
    bars.map((bar) => bar.close),
    n,
  );
  const two = slowEmaOf(one, n);
  const three = slowEmaOf(two, n);
  return {
    dema: one.map((value, i) => 2 * value - two[i]!),
    tema: one.map((value, i) => 3 * value - 3 * two[i]! + three[i]!),
  };
}

export function slowAtr(bars: readonly Bar[], n: number): Series {
  const out: Series = [];
  const ranges: Series = [];
  bars.forEach(({ high, low }, at) => {
    const before = at ? bars[at - 1]!.close : NaN;
    ranges.push(at ? Math.max(high - low, Math.abs(high - before), Math.abs(low - before)) : high - low);
    if (at < n - 1) {
      out.push(NaN);
    } else if (at === n - 1) {
      out.push(sum(ranges) / n);
    } else {
      out.push((out[at - 1]! * (n - 1) + ranges[at]!) / n);
    }
  });
  return out;
}

export function slowStochastic(
  bars: readonly Bar[],
  n: number,
  smoothing: number,
  signal: number,
): { k: Series; d: Series } {
  const place = (at: number) => {
    const window = last(bars, at, n);
    const top = Math.max(...window.map((bar) => bar.high));
    const bottom = Math.min(...window.map((bar) => bar.low));
    return top === bottom ? 50 : ((bars[at]!.close - bottom) / (top - bottom)) * 100;
  };
  const mean = (count: number, at: number, value: (at: number) => number) => {
    let all = 0;
    for (let back = 0; back < count; back++) {
      all += value(at - back);
    }
    return all / count;
  };
  const k = (at: number) => mean(smoothing, at, place);
  return {
    k: each(bars, n + smoothing - 1, k),
    d: each(bars, n + smoothing + signal - 2, (at) => mean(signal, at, k)),
  };
}
