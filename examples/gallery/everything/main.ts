import { createChart } from '@candlespan/core';
import { alerts } from '@candlespan/alerts';
import { area, bars, baseline, candles, chartType, heikinAshi, hollowCandles, line } from '@candlespan/chart-types';
import { compare } from '@candlespan/compare';
import { contextMenu } from '@candlespan/context-menu';
import { customDialog } from '@candlespan/core/custom-dialog';
import {
  arrow,
  arrowDown,
  arrowUp,
  brush,
  callout,
  channel,
  cyclicLines,
  curve,
  drawings,
  ellipse,
  elliottCorrection,
  elliottImpulse,
  fibonacci,
  fibonacciChannel,
  fibonacciExtension,
  fibonacciFan,
  fibonacciTimeZones,
  headAndShoulders,
  horizontalLine,
  horizontalRay,
  longPosition,
  measure,
  path,
  pitchfork,
  priceLabel,
  ray,
  rectangle,
  regressionChannel,
  shortPosition,
  text,
  timeRange,
  trendLine,
  triangle,
  verticalLine,
  xabcd,
} from '@candlespan/drawings';
import { ema, indicators, macd, rsi, sma } from '@candlespan/indicators';
import { layouts, layoutStore } from '@candlespan/layouts';
import { chartSettings } from '@candlespan/toolbar/chart-settings';
import { intervalMenu } from '@candlespan/toolbar/interval-menu';
import { more } from '@candlespan/toolbar/more';
import { navigation } from '@candlespan/toolbar/navigation';
import { quote } from '@candlespan/toolbar/quote';
import { priceScale } from '@candlespan/chart-types/scales';
import { localAlerts, localLayouts } from '@candlespan/core/storage';
import { symbolSearch } from '@candlespan/toolbar/symbol-search';
import { volume } from '@candlespan/indicators/volume';
import { volumeStudies } from '@candlespan/indicators/volume-studies';
import { deposit } from '../deposit.ts';
import { datafeed, search, since } from '../made-up-exchange.ts';

// Your id of the trader, and a name for this page.
const store = layoutStore({ here: localLayouts('demo-user/everything') });

createChart(document.querySelector<HTMLElement>('#chart')!, {
  // Where the trader was the last time, or your start.
  ...(store.last('main') ?? { symbol: 'ACME', interval: '5s' }),
  datafeed,
  // The row above the chart has the name and the interval.
  legend: { symbol: false },
  // The buttons stand in this order, from the left and from the right.
  modules: [
    symbolSearch({ search }),
    // Your backend knows the close that a change is counted from.
    quote({ since }),
    compare({ search }),
    chartType({ available: [candles, hollowCandles, bars, line, area, baseline, heikinAshi] }),
    intervalMenu({ favorites: ['5s', '15s', '30s', '1m'] }),
    indicators({ available: [sma, ema, rsi, macd] }),
    // A bar beside the chart, and a button in a narrow one.
    drawings({
      available: [
        trendLine,
        horizontalLine,
        verticalLine,
        ray,
        horizontalRay,
        arrow,
        channel,
        regressionChannel,
        cyclicLines,
        fibonacci,
        fibonacciExtension,
        fibonacciChannel,
        fibonacciFan,
        fibonacciTimeZones,
        pitchfork,
        rectangle,
        triangle,
        ellipse,
        timeRange,
        path,
        curve,
        brush,
        xabcd,
        headAndShoulders,
        elliottImpulse,
        elliottCorrection,
        longPosition,
        shortPosition,
        measure,
        text,
        callout,
        priceLabel,
        arrowUp,
        arrowDown,
      ],
    }),
    priceScale(),
    layouts({ store, chart: 'main' }),
    // Kept in this browser, and this page watches the prices.
    alerts({ source: localAlerts({ user: 'demo-user', feed: 'made-up' }) }),
    navigation(),
    volume(),
    // In the menu of the indicators, under "Volume".
    volumeStudies({ initial: [] }),
    chartSettings(),
    // A right click, or a long press with a finger.
    contextMenu(),
    // A dialog of yours, and its button.
    customDialog({
      name: 'deposit',
      title: 'Deposit',
      button: { label: 'Deposit', look: 'primary' },
      content: deposit,
    }),
    // What does not fit into the row goes into a list "More", the last ones first.
    more(),
  ],
});
