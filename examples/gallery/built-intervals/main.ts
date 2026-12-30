import { createChart } from '@candlespan/core';
import { builtIntervals, type BuiltFrom } from '@candlespan/core/built-intervals';
import { view } from '@candlespan/core/view';
import { intervalMenu } from '@candlespan/toolbar/interval-menu';
import { navigation } from '@candlespan/toolbar/navigation';
import { exchange } from './exchange.ts';
import { startLesson } from './lesson.ts';

// Each interval that the exchange does not have, with the one that it is built from. The menu offers them like the others.
const built: BuiltFrom = { '5m': '1m', '15m': '1m', '1h': '1m', '4h': '1m', '1W': '1D' };

const chart = createChart(document.querySelector<HTMLElement>('#chart')!, {
  symbol: 'ACME',
  interval: '5m',
  datafeed: builtIntervals(exchange, built),
  modules: [intervalMenu({ favorites: ['1m', '5m', '15m', '1h', '4h', '1D', '1W'] }), navigation(), view()],
});

// Only for this page: the table beside the chart. It reads the candles of the chart with `view()`.
startLesson(chart, chart.modules.view!, built);
