import { scriptOf } from './program.ts';

/** Scripts that keep what they want in variables of their own, so nobody can read out of them how far back they see. */
export const MEMORY_SCRIPTS = {
  'an average by hand': scriptOf(`start() {
    let mean = NaN
    return ({ close }) => ({ value: (mean = Number.isNaN(mean) ? close : mean + (2 / 51) * (close - mean)) })
  }`),
  'the difference of two averages': scriptOf(`start() {
    const quick = _script.ema(10), calm = _script.ema(30)
    return ({ close }) => ({ value: quick(close) - calm(close) })
  }`),
  'a trailing stop': scriptOf(`start() {
    let stop = 0, up = true, size = NaN
    return ({ high, low, close }) => {
      const now = high - low, middle = (high + low) / 2
      size = Number.isNaN(size) ? now : size + (now - size) / 10
      if (up) {
        stop = Math.max(stop, middle - 3 * size)
        if (close < stop) { up = false; stop = middle + 3 * size }
      } else {
        stop = Math.min(stop, middle + 3 * size)
        if (close > stop) { up = true; stop = middle - 3 * size }
      }
      return { value: up ? 1 : -1 }
    }
  }`),
  'bars since the high of 50': scriptOf(`start() {
    const highs = []
    let since = NaN
    return ({ high }) => {
      highs.push(high)
      if (highs.length > 50) highs.shift()
      since = high === Math.max(...highs) ? 0 : since + 1
      return { value: since }
    }
  }`),
  'the true range over 14': scriptOf(
    'start() { const size = _script.atr(14); return (bar) => ({ value: size(bar) }) }',
  ),
};

export const UPS_MINUS_DOWNS = scriptOf(`start() {
  let sum = 0, before = NaN
  return ({ close }) => {
    if (close > before) sum++
    if (close < before) sum--
    before = close
    return { value: sum }
  }
}`);

/** Two ways to write it. Only the text of the first one names the day. */
export const HIGH_OF_YESTERDAY = scriptOf(`start() {
  let yesterday = NaN, today = NaN
  return ({ high, newDay }) => {
    if (newDay) { yesterday = today; today = high }
    today = Math.max(today, high)
    return { value: yesterday }
  }
}`);
