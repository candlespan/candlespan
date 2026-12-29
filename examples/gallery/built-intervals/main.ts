import { createChart } from '@candlespan/core'
import { builtIntervals } from '@candlespan/core/built-intervals'
import { intervalMenu } from '@candlespan/toolbar/interval-menu'
import { navigation } from '@candlespan/toolbar/navigation'
import { exchange } from './exchange.ts'

createChart(document.querySelector<HTMLElement>('#chart')!, {
  symbol: 'ACME',
  interval: '5m',
  // Each interval that the exchange does not have, with the one that it is built from. The menu offers them like the others.
  datafeed: builtIntervals(exchange, { '5m': '1m', '15m': '1m', '1h': '1m', '4h': '1m', '1W': '1D' }),
  modules: [intervalMenu({ favorites: ['1m', '5m', '15m', '1h', '4h', '1D', '1W'] }), navigation()],
})
