/** What a new script begins with. It works, so a press shows something at once. */
export const EXAMPLE = `import { ema, script, sma } from '@candlespan/scripts/sdk'

export default script({
  name: 'Trend',
  inputs: {
    fast: { type: 'integer', label: 'Fast', default: 10, min: 1 },
    slow: { type: 'integer', label: 'Slow', default: 40, min: 2 },
    fastColor: { type: 'color', label: 'Fast color', default: '#a855f7' },
    slowColor: { type: 'color', label: 'Slow color', default: '#14b8a6' },
  },
  plots: {
    quick: { type: 'line', color: 'fastColor' },
    calm: { type: 'line', color: 'slowColor' },
  },
  // Runs once, before the first bar.
  start({ fast, slow }) {
    const quick = ema(fast)
    const calm = sma(slow)
    // Runs for each bar, the oldest first, and gives each plot a value.
    return (bar) => {
      return { quick: quick(bar.close), calm: calm(bar.close) }
    }
  },
})
`;
