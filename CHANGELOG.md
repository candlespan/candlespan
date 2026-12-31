# Changelog

All packages of Candlespan have the same version, and each release has all of them.
They follow [semver](https://semver.org): before 1.0 the second number goes up when names or options
change, as from 0.1 to 0.2, and the third one for what only fixes or adds. Each such change is listed
here, with what to write in place of the old one.

## Unreleased

- 12 new [drawing tools](https://candlespan.com/docs/drawings/): long and short position, Fibonacci extension, pitchfork, horizontal ray,
  arrow, triangle, callout, XABCD pattern, head and shoulders, and two Elliott waves
- the bar beside the chart has one button for each group of tools, with a list beside it. The menu in a narrow chart has the groups too
- a page gets only the drawing tools that it imports. Until now it got all of them
- a tool of your own can stand in a group (`group`), name its points (`pointNames`), give one of them the time of another one
  (`timeFrom`), and have lines without an end (`endless`)
- a stored drawing whose number of points does not fit its tool is kept and not shown, as one whose tool is missing
- a browser without WebGL2 gets a whole chart too, drawn on a 2D canvas. Until now it got only a message. The same goes for as long as
  a browser has lost its graphics context, and for a driver that rejects the shaders: the chart goes on, and there is no `render-failed`
- a chart that stands still comes back after the end of the graphics process also if WebGL does not
- deprecated: the error code `webgl-unavailable`. No chart reports it any more, and a later version takes it away

## 0.1.4

- the candles no longer move to the side when the digits of the last price change, and the price axis has room before a price
  gets one more digit
- less work in each frame, above all for a new price: with 100,000 bars that takes about a quarter to two fifths less time
- a chart leaves the memory after `destroy()`. The last one could stay there with its bars
- new in the guides: a live chart in one HTML file, and Candlespan next to Lightweight Charts and Advanced Charts

## 0.1.3

- the legend, the name for screen readers and the note about a day that is too far back write an interval as you have translated it,
  such as `M1` for `1m`
- the console no longer sends you to your time zone when a live bar corrects a closed one
- new in the guides: a server that sends only the open bar, dark or light as the system has it, modules after the first
  candles, tests of your page, and a text for coding agents

## 0.1.2

- saved layouts: a change of another device that arrives while an older answer of your server is on its way is loaded too
- the README of each framework package shows how to start from an empty folder, and the guides show how to load only the language
  of the trader, how to check your feed, and how to save settings on your own server
- each package leads to its own guide from its page on npm

## 0.1.1

- the README of each package leads to its documentation at [candlespan.com](https://candlespan.com/)

## 0.1.0

The first version. It has

- a candlestick chart in WebGL with live prices, older history on demand, pan, zoom and a
  crosshair, by mouse, touch and keyboard, with no runtime dependencies
- 69 indicators, volume, volume profiles, and what you need to write your own
- other chart types and scales, and other symbols for comparison
- experimental: indicators that traders write in TypeScript, in a sandbox that nobody outside of the
  project has audited yet, and an editor for them
- drawings, price alerts, and events at their bars, such as dividends and news
- controls around the chart: intervals, symbol search, settings, dates, pictures and menus
- several charts with a shared symbol, saved layouts, and storage in the browser or on your
  server
- themes, English and eleven other languages, a React component, a Vue composable, a Svelte attachment, an Angular component, and an adapter for a datafeed that you have
  written for the TradingView charting library
- two templates of a whole page, and an example for each part
