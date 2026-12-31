// Trend, volatility and volume of docs/indicators.md once more, as slow and as plain as possible. Imports nothing from src,
// so that no mistake is shared.
import type { Bar } from '../../src/types.ts';
import { slowEma } from './slow-indicators.ts';
import { closes, mean, medians, slowPercent, slowSmma, sum, windows } from './slow-rates.ts';
import { slowAtr, slowBands } from './slow-studies.ts';

type Series = number[];
type Lines = Record<string, Series>;

const top = (bars: readonly Bar[]) => Math.max(...bars.map((bar) => bar.high));
const bottom = (bars: readonly Bar[]) => Math.min(...bars.map((bar) => bar.low));
/** For each bar what the last n of them give, with the bar before those. NaN before there are `needed` bars. */
const each = (bars: readonly Bar[], n: number, needed: number, value: (last: readonly Bar[]) => number): Series =>
  bars.map((_, at) => (at < needed - 1 ? NaN : value(bars.slice(at + 1 - n, at + 1))));

export function slowAroon(bars: readonly Bar[], n: number): Lines {
  const since = (last: readonly Bar[], is: (bar: Bar) => boolean) => [...last].reverse().findIndex(is);
  return {
    up: each(bars, n + 1, n + 1, (last) => (100 * (n - since(last, (bar) => bar.high === top(last)))) / n),
    down: each(bars, n + 1, n + 1, (last) => (100 * (n - since(last, (bar) => bar.low === bottom(last)))) / n),
  };
}

/** With one bar more in front, for the moves. */
const pairs = (last: readonly Bar[]) => last.slice(1).map((bar, i) => [bar, last[i]!] as const);
const rangeOf = ([bar, before]: readonly [Bar, Bar]) =>
  Math.max(bar.high - bar.low, Math.abs(bar.high - before.close), Math.abs(bar.low - before.close));

export function slowVortex(bars: readonly Bar[], n: number): Lines {
  const share = (move: (pair: readonly [Bar, Bar]) => number) =>
    each(bars, n + 1, n + 1, (last) => {
      const range = sum(pairs(last).map(rangeOf));
      return range === 0 ? 1 : sum(pairs(last).map(move)) / range;
    });
  return {
    plus: share(([bar, before]) => Math.abs(bar.high - before.low)),
    minus: share(([bar, before]) => Math.abs(bar.low - before.high)),
  };
}

export const slowAlligator = (bars: readonly Bar[], jaw: number, teeth: number, lips: number): Lines => ({
  jaw: slowSmma(medians(bars), jaw),
  teeth: slowSmma(medians(bars), teeth),
  lips: slowSmma(medians(bars), lips),
});

export function slowPowers(bars: readonly Bar[], n: number): { bull: Series; bear: Series } {
  const average = slowEma(closes(bars), n);
  return { bull: bars.map((bar, i) => bar.high - average[i]!), bear: bars.map((bar, i) => bar.low - average[i]!) };
}

export function slowChandelier(bars: readonly Bar[], n: number, times: number): Lines {
  const range = slowAtr(bars, n);
  return {
    long: each(bars, n, n, top).map((value, i) => value - times * range[i]!),
    short: each(bars, n, n, bottom).map((value, i) => value + times * range[i]!),
  };
}

/** Looks from each turn for the next one: the first bar that has come back far enough from the furthest price until there. */
export function slowZigzag(bars: readonly Bar[], percent: number): Series {
  const search = (start: number, isUp: boolean) => {
    for (let at = start; at < bars.length; at++) {
      const seen = bars.slice(start, at + 1);
      const best = isUp ? top(seen) : bottom(seen);
      const place = start + seen.findIndex((bar) => (isUp ? bar.high : bar.low) === best);
      const gone = isUp ? best - bars[at]!.low : bars[at]!.high - best;
      if (place < at && gone >= (best * percent) / 100) {
        return { place, best, seenAt: at };
      }
      if (at === bars.length - 1) {
        return { place, best, seenAt: undefined };
      }
    }
    throw new Error('no bars');
  };
  const from = (isUp: boolean) => {
    const turns: { place: number; best: number; isSure: boolean }[] = [];
    for (let [at, up] = [0 as number | undefined, isUp]; at !== undefined; up = !up) {
      const { place, best, seenAt } = search(at, up);
      turns.push({ place, best, isSure: seenAt !== undefined });
      at = seenAt;
    }
    return turns;
  };
  const ways = [from(true), from(false)]
    .filter(([first]) => first!.isSure)
    .sort(([one], [other]) => one!.place - other!.place);
  const turns = ways[0] ?? [];
  const values = bars.map(() => NaN);
  const points = turns.map(({ place, best }) => [place, best] as const);
  const end = bars.length - 1;
  if (points.length && points.at(-1)![0] < end) {
    points.push([end, bars[end]!.close]);
  }
  points.forEach(([place, best], i) => {
    values[place] = best;
    const next = points[i + 1];
    if (next) {
      for (let at = place + 1; at < next[0]; at++) {
        values[at] = (best * (next[0] - at) + next[1] * (at - place)) / (next[0] - place);
      }
    }
  });
  return values;
}

/** By the bar that is the high or the low, and not by the one that proves it. */
export function slowFractals(bars: readonly Bar[], n: number): { high: number[]; low: number[] } {
  const found: { high: number[]; low: number[] } = { high: [], low: [] };
  for (let at = n; at + n < bars.length; at++) {
    const others = [...bars.slice(at - n, at), ...bars.slice(at + 1, at + n + 1)];
    if (others.every((bar) => bar.high < bars[at]!.high)) {
      found.high.push(at);
    }
    if (others.every((bar) => bar.low > bars[at]!.low)) {
      found.low.push(at);
    }
  }
  return found;
}

export const slowPercentB = (bars: readonly Bar[], n: number, times: number) => {
  const { upper, lower } = slowBands(bars, n, times) as { upper: Series; lower: Series };
  return bars.map((bar, i) => (upper[i]! - lower[i]! < 1e-9 ? 0.5 : (bar.close - lower[i]!) / (upper[i]! - lower[i]!)));
};

export const slowBandwidth = (bars: readonly Bar[], n: number, times: number) => {
  const { upper, middle, lower } = slowBands(bars, n, times) as { upper: Series; middle: Series; lower: Series };
  return middle.map((value, i) => ((upper[i]! - lower[i]!) / value) * 100);
};

/** The estimate of the statistics books: the squares divided by one less. */
export const slowVolatility = (bars: readonly Bar[], n: number, perYear: number) =>
  windows(
    bars.map((bar, i) => (i ? Math.log(bar.close) - Math.log(bars[i - 1]!.close) : NaN)),
    n,
    (moves) => {
      const middle = sum(moves) / n;
      return 100 * Math.sqrt(sum(moves.map((move) => (move - middle) ** 2)) / (n - 1)) * Math.sqrt(perYear);
    },
  );

export function slowEnvelopes(bars: readonly Bar[], n: number, percent: number): Lines {
  const middle = mean(closes(bars), n);
  return {
    middle,
    upper: middle.map((value) => value * (1 + percent / 100)),
    lower: middle.map((value) => value * (1 - percent / 100)),
  };
}

export const slowChoppiness = (bars: readonly Bar[], n: number) =>
  bars.map((_, at) => {
    if (at < n - 1) {
      return NaN;
    }
    const last = bars.slice(at - n + 1, at + 1);
    const ranges = last.map((bar, i) => rangeOf([bar, bars[at - n + i] ?? { ...bar, close: bar.low }]));
    return top(last) === bottom(last) ? 100 : (100 * Math.log(sum(ranges) / (top(last) - bottom(last)))) / Math.log(n);
  });

export function slowMass(bars: readonly Bar[], smoothing: number, n: number): Series {
  const once = slowEma(
    bars.map((bar) => bar.high - bar.low),
    smoothing,
  );
  const twice = slowEma(once, smoothing);
  return windows(
    once.map((range, i) => (twice[i] === 0 ? 1 : range / twice[i]!)),
    n,
    sum,
  );
}

export const slowUlcer = (bars: readonly Bar[], n: number) =>
  windows(
    windows(closes(bars), n, (last) => (100 * (last.at(-1)! - Math.max(...last))) / Math.max(...last)),
    n,
    (last) => Math.sqrt(sum(last.map((depth) => depth ** 2)) / n),
  );

const flow = ({ high, low, close, volume }: Bar) =>
  high === low ? 0 : ((2 * close - high - low) / (high - low)) * volume!;
export const slowAd = (bars: readonly Bar[]) => bars.map((_, at) => sum(bars.slice(0, at + 1).map(flow)));
export const slowPvt = (bars: readonly Bar[]) =>
  bars.map((_, at) =>
    sum(pairs(bars.slice(0, at + 1)).map(([bar, before]) => (bar.close / before.close - 1) * bar.volume!)),
  );
export const slowCmf = (bars: readonly Bar[], n: number) =>
  each(bars, n, n, (last) => {
    const volume = sum(last.map((bar) => bar.volume!));
    return volume === 0 ? 0 : sum(last.map(flow)) / volume;
  });
export function slowChaikin(bars: readonly Bar[], fast: number, slow: number): Series {
  const [quick, lazy] = [slowEma(slowAd(bars), fast), slowEma(slowAd(bars), slow)];
  return quick.map((value, i) => value - lazy[i]!);
}
export const slowForce = (bars: readonly Bar[], n: number) =>
  slowEma(
    bars.map((bar, i) => (i ? bar.volume! * (bar.close - bars[i - 1]!.close) : NaN)),
    n,
  );
export const slowEase = (bars: readonly Bar[], n: number, divisor: number) =>
  mean(
    bars.map((bar, i) => {
      if (!i) {
        return NaN;
      }
      const distance = (bar.high + bar.low) / 2 - (bars[i - 1]!.high + bars[i - 1]!.low) / 2;
      const box = bar.volume! / divisor / (bar.high - bar.low);
      return bar.volume === 0 || bar.high === bar.low ? 0 : distance / box;
    }),
    n,
  );
export const slowPvo = (bars: readonly Bar[], fast: number, slow: number, signal: number) =>
  slowPercent(
    bars.map((bar) => bar.volume!),
    fast,
    slow,
    signal,
  );
