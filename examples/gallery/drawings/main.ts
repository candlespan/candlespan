import { createChart } from '@candlespan/core'
import { channel, drawings, fibonacci, horizontalLine, measure, ray, rectangle, regressionChannel, text, trendLine, verticalLine } from '@candlespan/drawings'
import { localSaved } from '@candlespan/core/storage'
import { createMarket } from '../made-up-market.ts'

const { datafeed } = createMarket({ seed: 7, start: 100 })

// Keeps what a trader draws in this browser. Pass the id of your user, and a name for this chart.
// For your own server, store what `onSave` gets and give it back as `saved`.
const { saved, save, moved } = localSaved('gallery', 'drawings')

const chart = createChart(document.querySelector<HTMLElement>('#chart')!, {
  symbol: 'ACME',
  interval: '5s',
  datafeed,
  saved,
  onSave: save,
  onChange: moved,
  // The menu above the chart has the tools in this order. With a single one it is a button.
  modules: [drawings({ available: [trendLine, horizontalLine, verticalLine, ray, channel, regressionChannel, rectangle, fibonacci, measure, text] })],
})

// Your code sees what the trader does, and can do the same: pick, add, select and remove.
const own = chart.modules.drawings
own?.watch(() => console.log('drawings of this symbol', own.now.drawings))
