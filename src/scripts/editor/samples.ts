import { EXAMPLE } from './example.ts';

const average = `import { ema, script, sma, wma } from '@candlespan/scripts/sdk'

const kinds = { simple: sma, weighted: wma, exponential: ema }

export default script({
  name: 'Average of your choice',
  inputs: {
    length: { type: 'integer', label: 'Length', default: 20, min: 1 },
    kind: {
      type: 'choice',
      label: 'Kind',
      // The words are saved, so never change them. The labels can change.
      options: ['simple', 'weighted', 'exponential'],
      default: 'exponential',
      labels: { simple: 'Simple', weighted: 'Weighted', exponential: 'Exponential' },
    },
    price: { type: 'source', label: 'Price', default: 'close' },
    wait: { type: 'switch', label: 'Only closed bars', default: false },
    line: { type: 'color', label: 'Line', default: '#3b82f6' },
  },
  plots: {
    average: { type: 'line', color: 'line' },
  },
  start({ length, kind, price, wait }) {
    const average = kinds[kind](length)
    return (bar) => {
      const value = average(bar[price])
      return { average: wait && !bar.closed ? null : value }
    }
  },
})
`;

const strength = `import { ema, rsi, script } from '@candlespan/scripts/sdk'

export default script({
  name: 'Strength',
  inputs: {
    length: { type: 'integer', label: 'Length', default: 14, min: 1 },
    smooth: { type: 'integer', label: 'Smoothing', default: 9, min: 1 },
    line: { type: 'color', label: 'Strength', default: '#a855f7' },
    average: { type: 'color', label: 'Average', default: '#e0a030' },
  },
  // Its values are no prices, so it gets a pane of its own.
  pane: 'own',
  range: { min: 0, max: 100 },
  levels: [30, 70],
  decimals: 1,
  plots: {
    strength: { type: 'line', color: 'line' },
    average: { type: 'line', color: 'average' },
  },
  start({ length, smooth }) {
    const strength = rsi(length)
    const average = ema(smooth)
    return (bar) => {
      // One function can feed the next.
      const value = strength(bar.close)
      return { strength: value, average: average(value) }
    }
  },
})
`;

const channel = `import { highest, lowest, script } from '@candlespan/scripts/sdk'

export default script({
  name: 'Channel',
  description: 'Highest and lowest price of the last bars',
  inputs: {
    length: { type: 'integer', label: 'Length', default: 20, min: 1 },
    edge: { type: 'color', label: 'Edges', default: '#3b82f6' },
    center: { type: 'color', label: 'Middle', default: '#94a3b8' },
  },
  plots: {
    top: { type: 'line', color: 'edge' },
    middle: { type: 'line', color: 'center' },
    bottom: { type: 'line', color: 'edge' },
  },
  start({ length }) {
    const highestOf = highest(length)
    const lowestOf = lowest(length)
    return (bar) => {
      const top = highestOf(bar.high)
      const bottom = lowestOf(bar.low)
      return { top, middle: (top + bottom) / 2, bottom }
    }
  },
})
`;

const bands = `import { deviation, script, sma } from '@candlespan/scripts/sdk'

export default script({
  name: 'Bands',
  description: 'Average and how far the price moves',
  inputs: {
    length: { type: 'integer', label: 'Length', default: 20, min: 2 },
    width: { type: 'number', label: 'Width', default: 2, min: 0 },
    edge: { type: 'color', label: 'Edges', default: '#3b82f6' },
    center: { type: 'color', label: 'Average', default: '#e0a030' },
    opacity: { type: 'integer', label: 'Area in percent', default: 10, min: 0, max: 100 },
  },
  plots: {
    upper: { type: 'line', color: 'edge' },
    average: { type: 'line', color: 'center' },
    lower: { type: 'line', color: 'edge' },
  },
  fills: [{ between: ['upper', 'lower'], color: 'edge', opacity: 'opacity' }],
  start({ length, width }) {
    const averageOf = sma(length)
    const spreadOf = deviation(length)
    return (bar) => {
      const average = averageOf(bar.close)
      // The more the price moves, the wider they are.
      const spread = width * spreadOf(bar.close)
      return { upper: average + spread, average, lower: average - spread }
    }
  },
})
`;

const day = `import { script } from '@candlespan/scripts/sdk'

export default script({
  name: 'Average price of the day',
  inputs: {
    line: { type: 'color', label: 'Line', default: '#e0a030' },
  },
  plots: {
    average: { type: 'line', color: 'line' },
  },
  start() {
    let money = 0
    let volume = 0
    return (bar) => {
      // By the clock of the exchange.
      if (bar.newDay) {
        money = 0
        volume = 0
      }
      // Without a volume it is NaN, and there is no line.
      money += bar.typical * bar.volume
      volume += bar.volume
      return { average: money / volume }
    }
  },
})
`;

const stop = `import { atr, script } from '@candlespan/scripts/sdk'

export default script({
  name: 'Stop that follows',
  inputs: {
    length: { type: 'integer', label: 'Length', default: 14, min: 1 },
    times: { type: 'number', label: 'Distance', default: 3, min: 0.1 },
    below: { type: 'color', label: 'Below the price', default: '#14b8a6' },
    above: { type: 'color', label: 'Above the price', default: '#ec4899' },
  },
  plots: {
    below: { type: 'line', color: 'below' },
    above: { type: 'line', color: 'above' },
  },
  start({ length, times }) {
    const rangeOf = atr(length)
    // What has to be known at the next bar stands here.
    let stop = NaN
    let isRising = true
    return (bar) => {
      const distance = times * rangeOf(bar)
      // Not enough bars yet.
      if (Number.isNaN(distance)) return { below: NaN, above: NaN }
      const isBroken = isRising ? bar.close < stop : bar.close > stop
      if (isBroken) isRising = !isRising
      const next = isRising ? bar.close - distance : bar.close + distance
      // It only comes closer, until the price goes through it.
      if (isBroken || Number.isNaN(stop)) stop = next
      else stop = isRising ? Math.max(stop, next) : Math.min(stop, next)
      return { below: isRising ? stop : null, above: isRising ? null : stop }
    }
  },
})
`;

const turns = `import { ema, script, swingHigh, swingLow } from '@candlespan/scripts/sdk'

export default script({
  name: 'Turning points',
  description: 'Highs and lows that stand out, and where the trend goes',
  inputs: {
    length: { type: 'integer', label: 'Bars before', default: 10, min: 1 },
    wait: { type: 'integer', label: 'Bars after', default: 5, min: 1, max: 500 },
    slow: { type: 'integer', label: 'Average', default: 50, min: 2 },
    up: { type: 'color', label: 'Rising', default: '#14b8a6' },
    down: { type: 'color', label: 'Falling', default: '#ec4899' },
  },
  plots: {
    average: { type: 'line', color: 'up' },
    // A high is only known some bars later, and drawn where it was.
    high: { type: 'mark', place: 'above', color: 'down', back: 'wait' },
    low: { type: 'mark', place: 'below', color: 'up', back: 'wait' },
  },
  start({ length, wait, slow }) {
    const averageOf = ema(slow)
    const highOf = swingHigh(length, wait)
    const lowOf = swingLow(length, wait)
    let before = NaN
    return (bar) => {
      const average = averageOf(bar.close)
      const isFalling = average < before
      before = average
      const [high, low] = [highOf(bar.high), lowOf(bar.low)]
      return {
        // Each bar can have a color of its own.
        average: { value: average, color: isFalling ? 'down' : 'up' },
        // A price that is known gets a mark with it, all other bars get none.
        high: Number.isNaN(high) ? null : high.toFixed(2),
        low: Number.isNaN(low) ? null : low.toFixed(2),
      }
    }
  },
})
`;

/** What a trader can begin with. A new script has the first one. Each one works as it is. */
export const SAMPLES: readonly string[] = [EXAMPLE, average, strength, channel, bands, day, stop, turns];
