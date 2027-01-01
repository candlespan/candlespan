// Averages and oscillators of docs/indicators.md once more, as slow and as plain as possible. Imports nothing from src, so
// that no mistake is shared.
import type { Bar } from '../../src/types.ts';
import { slowEma, slowRsi } from './slow-indicators.ts';

type Series = number[];
type Lines = Record<string, Series>;

export const sum = (values: Series) => values.reduce((all, value) => all + value, 0);
export const closes = (bars: readonly Bar[]) => bars.map((bar) => bar.close);
export const medians = (bars: readonly Bar[]) => bars.map((bar) => (bar.high + bar.low) / 2);
/** For each place what the last n values give. NaN before there are so many known ones. */
export const windows = (values: Series, n: number, value: (last: Series) => number): Series =>
  values.map((_, at) => {
    const last = values.slice(Math.max(0, at - n + 1), at + 1);
    return last.length < n || last.some(Number.isNaN) ? NaN : value(last);
  });
export const mean = (values: Series, n: number) => windows(values, n, (last) => sum(last) / n);
const minus = (one: Series, other: Series) => one.map((value, i) => value - other[i]!);
const before = (values: Series, at: number, back: number) => (at < back ? NaN : values[at - back]!);
const change = (values: Series) => values.map((value, at) => value - before(values, at, 1));
export const slowRoc = (values: Series, n: number) =>
  values.map((value, at) => (value / before(values, at, n) - 1) * 100);

/** Wilder's work sheet: the average before counts n - 1 times. */
export function slowSmma(values: Series, n: number): Series {
  const out: Series = [];
  values.forEach((value, at) => {
    out.push(at < n - 1 ? NaN : at === n - 1 ? sum(values.slice(0, n)) / n : (out[at - 1]! * (n - 1) + value) / n);
  });
  return out;
}

/** The line of least squares y = a + b x through the last n values, at the last x. */
export const slowLsma = (values: Series, n: number) =>
  windows(values, n, (last) => {
    if (n === 1) {
      return last[0]!;
    }
    const xs = last.map((_, x) => x);
    const slope =
      (n * sum(last.map((y, x) => x * y)) - sum(xs) * sum(last)) / (n * sum(xs.map((x) => x * x)) - sum(xs) ** 2);
    return (sum(last) - slope * sum(xs)) / n + slope * (n - 1);
  });

export const slowVwma = (bars: readonly Bar[], n: number) =>
  bars.map((_, at) => {
    if (at < n - 1) {
      return NaN;
    }
    const last = bars.slice(at - n + 1, at + 1);
    return sum(last.map((bar) => bar.close * bar.volume!)) / sum(last.map((bar) => bar.volume!));
  });

export function slowKama(values: Series, n: number, fast: number, slow: number): Series {
  let now = NaN;
  return values.map((value, at) => {
    if (at === n - 1) {
      now = value;
    }
    if (at < n) {
      return NaN;
    }
    let way = 0;
    for (let i = at - n + 1; i <= at; i++) {
      way += Math.abs(values[i]! - values[i - 1]!);
    }
    const efficiency = way === 0 ? 0 : Math.abs(value - values[at - n]!) / way;
    const smoothing = (efficiency * (2 / (fast + 1) - 2 / (slow + 1)) + 2 / (slow + 1)) ** 2;
    now = now + smoothing * (value - now);
    return now;
  });
}

export const slowAlma = (values: Series, n: number, offset: number, sigma: number) =>
  windows(values, n, (last) => {
    const middle = offset * (n - 1);
    const width = n / sigma;
    const weights = last.map((_, i) => Math.exp(-((i - middle) ** 2) / (2 * width ** 2)));
    return sum(last.map((value, i) => value * weights[i]!)) / sum(weights);
  });

export function slowStochRsi(values: Series, rsi: number, n: number, smoothing: number, signal: number): Lines {
  // While the price stands still the RSI does too, and only its rounding errors move.
  const strength = slowRsi(values, rsi).map((value) => Math.round(value * 1e8) / 1e8);
  const place = windows(strength, n, (last) => {
    const [top, bottom] = [Math.max(...last), Math.min(...last)];
    return top === bottom ? 50 : (100 * (last.at(-1)! - bottom)) / (top - bottom);
  });
  const k = mean(place, smoothing);
  return { k, d: mean(k, signal) };
}

export function slowTrix(values: Series, n: number, signal: number): Lines {
  const value = slowRoc(slowEma(slowEma(slowEma(values, n), n), n), 1);
  return { value, signal: slowEma(value, signal) };
}

/** As others write it: 100 * (fast / slow - 1). */
export function slowPercent(values: Series, fast: number, slow: number, signal: number): Lines {
  const lazy = slowEma(values, slow);
  const value = slowEma(values, fast).map((quick, i) => (lazy[i] === 0 ? 0 : 100 * (quick / lazy[i]! - 1)));
  const smooth = slowEma(value, signal);
  return { value, signal: smooth, histogram: minus(value, smooth) };
}

export const slowAwesome = (bars: readonly Bar[], fast: number, slow: number) =>
  minus(mean(medians(bars), fast), mean(medians(bars), slow));

export function slowUltimate(bars: readonly Bar[], one: number, two: number, three: number): Series {
  const share = (at: number, n: number) => {
    let [pressure, range] = [0, 0];
    for (let i = at - n + 1; i <= at; i++) {
      const last = bars[i - 1]!.close;
      pressure += bars[i]!.close - Math.min(bars[i]!.low, last);
      range += Math.max(bars[i]!.high, last) - Math.min(bars[i]!.low, last);
    }
    return range === 0 ? 0.5 : pressure / range;
  };
  return bars.map((_, at) =>
    at < Math.max(one, two, three) ? NaN : (100 * (4 * share(at, one) + 2 * share(at, two) + share(at, three))) / 7,
  );
}

export function slowTsi(values: Series, long: number, short: number, signal: number): Lines {
  const twice = (moves: Series) => slowEma(slowEma(moves, long), short);
  const sizes = twice(change(values).map(Math.abs));
  const value = twice(change(values)).map((move, i) => (sizes[i] === 0 ? 0 : (move / sizes[i]!) * 100));
  return { value, signal: slowEma(value, signal) };
}

export const slowCmo = (values: Series, n: number) =>
  windows(change(values), n, (last) => {
    const up = sum(last.filter((move) => move > 0));
    const down = -sum(last.filter((move) => move < 0));
    return up + down === 0 ? 0 : (100 * (up - down)) / (up + down);
  });

export function slowConnors(values: Series, n: number, streakLength: number, rank: number): Series {
  const streak: Series = [];
  values.forEach((value, at) => {
    const sign = at === 0 ? 0 : Math.sign(value - values[at - 1]!);
    const last = streak[at - 1] ?? 0;
    streak.push(sign === 0 ? 0 : Math.sign(last) === sign ? last + sign : sign);
  });
  const [prices, streaks] = [slowRsi(values, n), slowRsi(streak, streakLength)];
  const rates = slowRoc(values, 1);
  return values.map((_, at) => {
    if (at < rank + 1) {
      return NaN;
    }
    const lower = rates.slice(at - rank, at).filter((rate) => rate < rates[at]!).length;
    return (prices[at]! + streaks[at]! + (lower / rank) * 100) / 3;
  });
}

export function slowCoppock(values: Series, long: number, short: number, n: number): Series {
  const [slow, quick] = [slowRoc(values, long), slowRoc(values, short)];
  return windows(
    slow.map((rate, i) => rate + quick[i]!),
    n,
    (last) => sum(last.map((value, i) => value * (i + 1))) / sum(last.map((_, i) => i + 1)),
  );
}

export function slowKst(values: Series, rates: readonly number[], means: readonly number[], signal: number): Lines {
  const [one, two, three, four] = rates.map((n, i) => mean(slowRoc(values, n), means[i]!)) as [
    Series,
    Series,
    Series,
    Series,
  ];
  const value = values.map((_, i) => one[i]! + 2 * two[i]! + 3 * three[i]! + 4 * four[i]!);
  return { value, signal: mean(value, signal) };
}

export function slowFisher(bars: readonly Bar[], n: number): Lines {
  let [value, last] = [0, 0];
  const fisher = windows(medians(bars), n, (window) => {
    const [top, bottom] = [Math.max(...window), Math.min(...window)];
    value = 0.33 * 2 * ((top === bottom ? 0.5 : (window.at(-1)! - bottom) / (top - bottom)) - 0.5) + 0.67 * value;
    if (value > 0.999) {
      value = 0.999;
    }
    if (value < -0.999) {
      value = -0.999;
    }
    last = 0.5 * Math.log((1 + value) / (1 - value)) + 0.5 * last;
    return last;
  });
  return { fisher, trigger: [NaN, ...fisher].slice(0, bars.length) };
}

export function slowDpo(values: Series, n: number): Series {
  const back = (n % 2 ? (n - 1) / 2 : n / 2) + 1;
  return mean(values, n).map((average, at) => before(values, at, back) - average);
}

export const slowBop = (bars: readonly Bar[], n: number) =>
  mean(
    bars.map(({ open, high, low, close }) => (high === low ? 0 : (close - open) / (high - low))),
    n,
  );
