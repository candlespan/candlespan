// The table of the formulas once more, as slow and as plain as possible. Imports nothing, so that no mistake is shared.

/** Every value is added up again from its own prices. */
export function slowSma(prices: number[], n: number): number[] {
  const out: number[] = [];
  for (let bar = 0; bar < prices.length; bar++) {
    if (bar < n - 1) {
      out.push(NaN);
      continue;
    }
    let sum = 0;
    for (let back = 0; back < n; back++) {
      sum += prices[bar - back]!;
    }
    out.push(sum / n);
  }
  return out;
}

/** The first bars without a price, if any, are not counted. */
export function slowEma(prices: number[], n: number): number[] {
  const out: number[] = [];
  const seen: number[] = [];
  const weight = 2 / (n + 1);
  for (const price of prices) {
    if (Number.isNaN(price)) {
      out.push(NaN);
      continue;
    }
    seen.push(price);
    if (seen.length < n) {
      out.push(NaN);
    } else if (seen.length === n) {
      let sum = 0;
      for (const each of seen) {
        sum += each;
      }
      out.push(sum / n);
    } else {
      out.push(price * weight + out[out.length - 1]! * (1 - weight));
    }
  }
  return out;
}

/** As Wilder wrote it: the average before counts n - 1 times, the new change once. */
export function slowRsi(prices: number[], n: number): number[] {
  const out: number[] = [];
  let up = 0;
  let down = 0;
  for (let bar = 0; bar < prices.length; bar++) {
    const step = bar === 0 ? 0 : prices[bar]! - prices[bar - 1]!;
    const rise = step > 0 ? step : 0;
    const fall = step < 0 ? -step : 0;
    if (bar <= n) {
      up += rise;
      down += fall;
      if (bar === n) {
        up /= n;
        down /= n;
      }
    } else {
      up = (up * (n - 1) + rise) / n;
      down = (down * (n - 1) + fall) / n;
    }
    if (bar < n) {
      out.push(NaN);
    } else if (up === 0 && down === 0) {
      out.push(50);
    } else if (down === 0) {
      out.push(100);
    } else {
      out.push(100 - 100 / (1 + up / down));
    }
  }
  return out;
}

export function slowMacd(prices: number[], fast: number, slow: number, signal: number) {
  const quick = slowEma(prices, fast);
  const lazy = slowEma(prices, slow);
  const line: number[] = [];
  for (let bar = 0; bar < prices.length; bar++) {
    line.push(quick[bar]! - lazy[bar]!);
  }
  const smooth = slowEma(line, signal);
  const columns: number[] = [];
  for (let bar = 0; bar < prices.length; bar++) {
    columns.push(line[bar]! - smooth[bar]!);
  }
  return { macd: line, signal: smooth, histogram: columns };
}
