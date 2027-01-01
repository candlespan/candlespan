# Changelog

All packages of Candlespan have the same version, and each release has all of them.
They follow [semver](https://semver.org): before 1.0 the second number goes up when names or options
change, as from 0.1 to 0.2, and the third one for what only fixes or adds. Each such change is listed
here, with what to write in place of the old one.

## 0.1.7

A chart with the TradingView adapter now says by itself that prices are delayed, where `delay` or `data_status` of the symbol say so. The
warning in the console is gone. If your page has such a note of its own, traders see both.

New:

- delayed prices are marked: a [datafeed](https://candlespan.com/docs/datafeed/) says with `delayed` of a symbol how many milliseconds its
  prices are behind, `true` when it does not know, or `'end-of-day'`. "Delayed by 15 min" then stands in the legend, in the module `quote`,
  in the row of a compared symbol, in the name for a screen reader, and in `notices` of `onReadout`. `live` still tells of the connection
  alone, and [alerts](https://candlespan.com/docs/alerts/) on delayed prices fire as late as these come

Guides:

- [TradingView-style datafeeds](https://candlespan.com/docs/tradingview/): how your page passes on that the connection is lost, so that an
  old price does not look live
- [plain JavaScript](https://candlespan.com/docs/javascript/): the sample with bars of your own says "Not live". If you have copied it, call
  `onDisconnect` in `subscribeBars` as it does now, or the last close looks like the price of now
- [layouts](https://candlespan.com/docs/layouts/): why the module has to be there from the start

## 0.1.6

Three things of your page can behave in another way:

- `controls: false` of the settings and of the events also takes their item out of the context menu. Your own button calls their `open(button)`
- `view.times.set` throws for times that end before they begin. Until now it took them without a word
- code that calls `shapes` of a drawing tool by itself, such as a test of your own tool, has to pass `number` too. A tool that only the
  chart calls needs no change

New:

- 12 more [drawing tools](https://candlespan.com/docs/drawings/): ellipse, path, curve, brush, time range, cyclic lines, channel, fan and
  time zones of Fibonacci, price label, and an arrow up and down. A rectangle can go on to the right as a zone, with words and a middle line
- drawings: a tool with a star has a button of its own in the bar, "Lock all" locks all of them, "Show from" hides one on shorter
  intervals, and "Hide all" stays on when a new one is drawn
- a tool of your own can have as many points as the trader likes (`maxPoints`), be drawn by hand (`freehand`), fill more than four corners,
  and write numbers in the language of the chart (`number`)
- upcoming events stay in the list for a trader who looks far back. A source on your server gets a second request for them then

Fixed:

- saved layouts: a tab with the old version of your page never writes over what the new one has stored, and its menu says so. What was
  taken back after a lost answer stays taken back, an old change in a full browser does not count over a later one, and two new tabs make
  one first layout together
- saved layouts: "Earlier versions" that come late do not open over another layout, where they could bring back the wrong one
- alerts of the browser: one that was moved while the browser could not store it fires at its new price, and after the data were cleared a
  new one counts at once. A new alert is not mistaken for another one that a phone has made at the same time
- a time that no date can hold, or a refusal of your server without a text, no longer breaks layouts, alerts or the script editor
- built intervals and reconnects: late history is noticed, and live bars that come later than the history keep the chart live. A datafeed
  that ignores `before` is an error
- a TradingView server that stops right before the last bar of a session is asked for the rest
- scripts of traders: an `import()` cannot hide behind the end of a comment, and a change back to the text of the example is kept after a
  reload
- "1,500" in a field for a number asks which number it is, and was 1.5 until now. The wide digits of a Japanese keyboard are read
- `view.times.set` and `goTo` answer `false` at once while the symbol cannot be loaded. Until now their promise never ended
- the picture of the chart, its caption and the name of its file are of one moment, also when the logo is slow or the symbol changes
- the open list "More" follows its buttons, so one that is disabled meanwhile cannot be pressed
- times: places in the future stay right after a change of the clocks, weeks can begin on Sunday, and the first of January has its own year
- smaller fixes in drawings, compare, the settings and the guides

## 0.1.5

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
- saved layouts: a page that moves from `localSaved` to layouts keeps the drawings and settings of before. Until now the first change made
  the rest vanish at the next load. What was already lost that way does not come back
- saved layouts: changes stay where they could get lost, as in a full browser, with two tabs that save at the same time, and after an
  answer of your server that got lost or came late
- `localAlerts` works on built intervals. Until now no alert of the browser fired there
- an alert is reached by a price that your datafeed counts in ticks, such as `57 * 0.01`. Until now about one in seven such prices passed
  an alert that stood exactly on it
- after a split an old alert waits until the trader confirms its price, also when the split came while the laptop slept or another
  symbol was shown, and then it is watched again
- alerts: a price that was reached within one bar while nobody watched is said too, after a sign out nobody sees what has fired for the
  account of before, and hundreds of alerts on one symbol cost less time with each price
- scripts of traders: a save and a delete never touch a version of another device that nobody has seen, an unsaved text overwrites no newer
  version, and an import whose answer got lost is not stored twice
- the newest day, week or month is there when a server stops right before it, and a new listing gets the bars before its first live one
- a last bar that the datafeed repeats brings no old price back, and built intervals keep the high and the low of the history after a sleep
- trading hours such as 09:05-16:00 build bars, and are read from a TradingView symbol
- the chart is sharp in a page with CSS zoom
- keyboard and screen readers: the element with the focus is in sight in long lists and low charts, undo and save work with a keyboard of
  another alphabet, and Enter and Escape of an input method are for its word alone
- about a hundred smaller fixes in drawings, compare, linked charts, the quote, menus, dates and the guides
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
