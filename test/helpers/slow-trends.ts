// More formulas of docs/indicators.md, as slow and as plain as possible. Imports nothing from src, so that no mistake is shared.
import type { Bar } from '../../src/types.ts';
import { slowAtr } from './slow-studies.ts';

type Series = number[];

const typical = (bar: Bar) => (bar.high + bar.low + bar.close) / 3;
const top = (bars: readonly Bar[]) => Math.max(...bars.map((bar) => bar.high));
const bottom = (bars: readonly Bar[]) => Math.min(...bars.map((bar) => bar.low));
const mean = (values: Series) => values.reduce((all, value) => all + value, 0) / values.length;
/** For each bar what the last n of them give, NaN before there are so many. */
const windows = (bars: readonly Bar[], n: number, value: (last: readonly Bar[]) => number): Series =>
  bars.map((_, at) => (at < n - 1 ? NaN : value(bars.slice(at + 1 - n, at + 1))));

/** With the sums of Wilder's work sheets, where the rest of the code has averages. */
export function slowAdx(bars: readonly Bar[], n: number, smoothing: number): Record<string, Series> {
  const [plus, minus, strength, adx]: Series[] = [[], [], [], []] as unknown as [Series, Series, Series, Series];
  let [upSum, downSum, rangeSum] = [0, 0, 0];
  bars.forEach((bar, at) => {
    const before = bars[at - 1];
    if (before) {
      const up = bar.high - before.high;
      const down = before.low - bar.low;
      const range = Math.max(bar.high - bar.low, Math.abs(bar.high - before.close), Math.abs(bar.low - before.close));
      const keep = at > n ? (n - 1) / n : 1;
      upSum = upSum * keep + (up > down && up > 0 ? up : 0);
      downSum = downSum * keep + (down > up && down > 0 ? down : 0);
      rangeSum = rangeSum * keep + range;
    }
    if (at < n) {
      return void [plus!, minus!, strength!, adx!].forEach((each) => each.push(NaN));
    }
    plus!.push((upSum / rangeSum) * 100);
    minus!.push((downSum / rangeSum) * 100);
    const all = plus!.at(-1)! + minus!.at(-1)!;
    strength!.push(all === 0 ? 0 : (100 * Math.abs(plus!.at(-1)! - minus!.at(-1)!)) / all);
    if (at < n + smoothing - 1) {
      adx!.push(NaN);
    } else if (at === n + smoothing - 1) {
      adx!.push(mean(strength!.slice(n)));
    } else {
      adx!.push((adx!.at(-1)! * (smoothing - 1) + strength!.at(-1)!) / smoothing);
    }
  });
  return { adx: adx!, plus: plus!, minus: minus! };
}

/** Looks back from each bar to the last one that broke the band, and takes the best band since. */
export function slowSupertrend(bars: readonly Bar[], n: number, times: number): { value: Series; isUp: boolean[] } {
  const range = slowAtr(bars, n);
  const upper: Series = [];
  const lower: Series = [];
  const isUp: boolean[] = [];
  const value: Series = [];
  bars.forEach(({ high, low, close }, at) => {
    const last = at ? bars[at - 1]!.close : NaN;
    const over = (high + low) / 2 + times * range[at]!;
    const under = (high + low) / 2 - times * range[at]!;
    const isFirst = Number.isNaN(range[at - 1] ?? NaN);
    upper.push(isFirst || last > upper[at - 1]! || over < upper[at - 1]! ? over : upper[at - 1]!);
    lower.push(isFirst || last < lower[at - 1]! || under > lower[at - 1]! ? under : lower[at - 1]!);
    const was = isFirst ? true : isUp[at - 1]!;
    isUp.push(close > upper[at]! ? true : close < lower[at]! ? false : was);
    value.push(isUp[at] ? lower[at]! : upper[at]!);
  });
  return { value, isUp };
}

/** One trade after the other, as Wilder tells it: each begins at the extreme of the one before. */
export function slowSar(bars: readonly Bar[], step: number, most: number): Series {
  if (!bars.length) {
    return [];
  }
  const out: Series = [NaN];
  let isLong = bars.length > 1 && bars[1]!.close >= bars[0]!.close;
  let entered = 0;
  let stop = isLong ? bars[0]!.low : bars[0]!.high;
  let highs = 1; // how often the trade had a new extreme, the first one counts
  const extremeOf = (from: number, to: number) =>
    isLong ? top(bars.slice(from, to + 1)) : bottom(bars.slice(from, to + 1));
  for (let at = 1; at < bars.length; at++) {
    const today = bars[at]!;
    if (isLong ? today.low <= stop : today.high >= stop) {
      const reached = extremeOf(entered, at - 1);
      isLong = !isLong;
      entered = at;
      highs = 1;
      const near = bars.slice(at - 1, at + 1);
      stop = isLong ? Math.min(reached, bottom(near)) : Math.max(reached, top(near));
    } else if (isLong ? today.high > extremeOf(entered, at - 1) : today.low < extremeOf(entered, at - 1)) {
      highs++;
    }
    out.push(stop);
    const next = stop + Math.min(most, step * highs) * (extremeOf(entered, at) - stop);
    const near = bars.slice(at - 1, at + 1);
    stop = isLong ? Math.min(next, bottom(near)) : Math.max(next, top(near));
  }
  return out;
}

export const slowCci = (bars: readonly Bar[], n: number): Series =>
  windows(bars, n, (last) => {
    const prices = last.map(typical);
    const average = mean(prices);
    const distance = mean(prices.map((price) => Math.abs(price - average)));
    return prices.every((price) => price === prices[0]) ? 0 : (prices.at(-1)! - average) / (0.015 * distance);
  });

export const slowWilliams = (bars: readonly Bar[], n: number): Series =>
  windows(bars, n, (last) =>
    top(last) === bottom(last) ? -50 : ((top(last) - last.at(-1)!.close) / (top(last) - bottom(last))) * -100,
  );

export const slowObv = (bars: readonly Bar[]): Series =>
  bars.map((_, at) => {
    let sum = 0;
    for (let i = 1; i <= at; i++) {
      sum +=
        bars[i]!.close > bars[i - 1]!.close
          ? bars[i]!.volume!
          : bars[i]!.close < bars[i - 1]!.close
            ? -bars[i]!.volume!
            : 0;
    }
    return sum;
  });

export const slowMfi = (bars: readonly Bar[], n: number): Series =>
  windows(bars, n + 1, (last) => {
    const money = last.map((bar) => typical(bar) * bar.volume!);
    let [rising, falling] = [0, 0];
    for (let i = 1; i <= n; i++) {
      if (typical(last[i]!) > typical(last[i - 1]!)) {
        rising += money[i]!;
      }
      if (typical(last[i]!) < typical(last[i - 1]!)) {
        falling += money[i]!;
      }
    }
    return rising + falling === 0 ? 50 : falling === 0 ? 100 : 100 - 100 / (1 + rising / falling);
  });

export function slowDonchian(bars: readonly Bar[], n: number): Record<string, Series> {
  return {
    upper: windows(bars, n, top),
    lower: windows(bars, n, bottom),
    middle: windows(bars, n, (last) => (top(last) + bottom(last)) / 2),
  };
}

/** `middle` is the EMA of another helper. */
export function slowKeltner(bars: readonly Bar[], middle: Series, times: number, n: number): Record<string, Series> {
  const range = slowAtr(bars, n);
  return {
    middle,
    upper: middle.map((value, i) => value + times * range[i]!),
    lower: middle.map((value, i) => value - times * range[i]!),
  };
}

export function slowIchimoku(bars: readonly Bar[], quick: number, calm: number, span: number): Record<string, Series> {
  const middle = (n: number) => windows(bars, n, (last) => (top(last) + bottom(last)) / 2);
  const [conversion, base] = [middle(quick), middle(calm)];
  return {
    conversion,
    base,
    leadingB: middle(span),
    leadingA: conversion.map((value, i) => 0.5 * value + 0.5 * base[i]!),
    lagging: bars.map((bar) => bar.close),
  };
}
