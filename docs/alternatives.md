# Candlespan, Lightweight Charts or Advanced Charts

TradingView has two free charting libraries: Lightweight Charts, which is open source, and
Advanced Charts, which is not. Candlespan is an open source alternative that stands between them:
you install it from npm like the first one, and it brings indicators, drawing tools and menus for
traders like the second one. Your page needs no logo and no link to us.

There are [other open source libraries](#other-open-source-libraries) for traders too, and some have more tools.

We make Candlespan, so read this page with that in mind. What it says about the others comes from
[their own pages](#where-this-comes-from), as of December 30, 2026, and for KLineChart and TradeCanvas as of January 2, 2027.

## Which one fits

**Take Lightweight Charts** when you want to show prices, and the rest of the page is yours. It
is smaller, has been in use for years, and has wrappers for iOS and Android.

**Take Advanced Charts** when you are a company with a public website, its license fits you, and your
traders want as many tools as possible. It has far more drawing tools and chart types than Candlespan.

**Take Candlespan** when traders should work on the chart, with indicators, drawings, alerts and saved
layouts, and you want open source code: also for a page behind a login, an internal tool or a
project of your own.

**Wait with Candlespan** when you need names and options that stay as they are. It is new: the first version is from
December 2026, and 0.2 may change them.

## Side by side

|                                           | Candlespan 0.1                                                      | Lightweight Charts 5.4                                             | Advanced Charts                                                                |
| ----------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| License                                   | Apache 2.0                                                          | Apache 2.0                                                         | Proprietary. Free for companies, on public websites                            |
| Name of the maker on your page            | Not needed                                                          | A notice and a link to TradingView, on a page that users can reach | The TradingView logo on the chart                                              |
| How you get it                            | npm                                                                 | npm                                                                | You ask for access to a private repository. It must not go into a public one   |
| A page with candles, minified and gzipped | 62 kB                                                               | 53 kB                                                              | 670 kB for the whole library. Its page does not say whether that is compressed |
| Drawn with                                | WebGL2, and Canvas without it                                       | Canvas                                                             | Not said                                                                       |
| Chart types                               | [7](chart-types.md)                                                 | 6, and more as plugins                                             | 17                                                                             |
| Indicators                                | [69](indicators.md), and your page loads only those that you import | Examples to copy                                                   | More than 110                                                                  |
| Your own indicators                       | Yes                                                                 | Yes, you calculate the values                                      | Yes, in JavaScript                                                             |
| Drawing tools for traders                 | [34](drawings.md), and two that count [volume](volume-studies.md)   | A plugin for lines at a price. More as examples to copy            | More than 80                                                                   |
| Price alerts on the chart                 | [Yes](alerts.md)                                                    | Examples to copy                                                   | No                                                                             |
| Logarithm, percent, index                 | [Yes](scales.md)                                                    | Yes                                                                | Yes                                                                            |
| Price axes                                | One                                                                 | Two                                                                | Up to eight                                                                    |
| Time zones                                | [Any, by its name](options.md)                                      | UTC. You shift the times yourself                                  | Yes                                                                            |
| Menus, symbol search, settings            | [Modules](using-modules.md) that you add                            | You build them                                                     | Built in                                                                       |
| Saved layouts                             | [Yes](layouts.md), in the browser or on your server                 | You build them                                                     | Yes, on a server or in a storage of yours                                      |
| Linked charts on one page                 | [Yes](linked-charts.md)                                             | You build it                                                       | Only in Trading Platform, which has a price                                    |
| Orders on the chart                       | No                                                                  | No                                                                 | Only in Trading Platform                                                       |
| React, Vue, Svelte, Angular               | A [package](using-modules.md) for each                              | Guides for React and Vue                                           | Examples                                                                       |
| iOS and Android                           | In a [WebView](embedding.md#a-native-app) that you set up           | Wrappers for both, around a WebView                                | In a WebView that you set up                                                   |

We measured the 62 and the 53 kB in the same way: a page that draws candles and nothing else, built with Vite. Ours
already loads older bars and knows the state of the connection. Each module adds to it, and
[Packages](../README.md#packages) says how much.

## Speed

Candles alone, with no indicator, in a chart of 1600 × 900 pixels with 200 or 2,800 bars in view. The time is what JavaScript
needs for one frame on average, in milliseconds. We measured on a Mac with an Apple M5 and a screen with 60 Hz, and a frame
there has 16.7 ms.

|                                       | Candlespan | Lightweight Charts 5.4 |
| ------------------------------------- | ---------- | ---------------------- |
| Moving the chart, 10,000 bars loaded  | 0.7 to 1.8 | 0.5 to 1.8             |
| Moving the chart, 100,000 bars loaded | 0.5 to 1.7 | 0.6 to 1.6             |
| A new price, 10,000 bars loaded       | 0.9 to 1.6 | 2.2 to 4.7             |
| A new price, 100,000 bars loaded      | 0.8 to 1.5 | 17 to 39               |

- **Up to some 10,000 bars you will see no difference.** Both drew 60 frames per second. Moving the chart took
  Lightweight Charts less time in Chromium, most of all with 2,800 bars in view, and Candlespan less in Firefox.
- **With 100,000 bars a new price takes Lightweight Charts longer**, because it goes through all loaded bars each time. With a new price in
  every frame it drew 55 to 56 frames per second in Chromium and 26 to 28 in Firefox, and Candlespan 60. Most feeds send fewer prices.

Each number has the lowest and the highest of two runs in Chromium and two in Firefox. What the graphics card does is
not in them. In a copy of our repository `npm run perf -- versus chromium` measures it again, and [Performance](performance.md)
has the times of Candlespan with indicators and many charts. We have not measured Advanced Charts.

## Other open source libraries

KLineChart brings indicators and drawing tools, and you build the buttons and menus around it. Vela, by LuxAlgo, and TradeCanvas
bring the menus for traders too.

|                                | Candlespan 0.1                           | KLineChart 10.1                                                                                                                       | Vela 0.11                                             | TradeCanvas 3.19       |
| ------------------------------ | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | ---------------------- |
| License                        | Apache 2.0                               | Apache 2.0, with [an exception](https://github.com/klinecharts/KLineChart/blob/main/LICENSE-EXCEPTION.md) that leaves out one company | Apache 2.0, and its NOTICE asks for a visible name    | MIT                    |
| Name of the maker on your page | Not needed                               | Not said                                                                                                                              | Its logo on the chart, or its name with a link nearby | Not needed             |
| Drawn with                     | WebGL2, and Canvas without it            | Canvas                                                                                                                                | WebGL2, or Canvas without it                          | Canvas or WebGL        |
| Indicators                     | [69](indicators.md)                      | 27                                                                                                                                    | More than 70                                          | 138                    |
| Drawing tools for traders      | [34](drawings.md)                        | 16                                                                                                                                    | 79                                                    | 76                     |
| Buttons and menus for traders  | [Modules](using-modules.md) that you add | You build them                                                                                                                        | Yes                                                   | Yes                    |
| Orders on the chart            | No                                       | Not said                                                                                                                              | Not said                                              | Yes                    |
| Packages for frameworks        | React, Vue, Svelte and Angular           | Not said                                                                                                                              | Not said                                              | React, Vue and Svelte  |
| A datafeed for TradingView     | Stays, with [an adapter](tradingview.md) | Not said                                                                                                                              | Not said                                              | Stays, with an adapter |

**Take KLineChart** when you want a small library without dependencies that has been in use for years, and the page around the
chart is yours.

**Take Vela or TradeCanvas** when your traders need many drawing tools, or, with TradeCanvas, when they place orders on the chart.

**Take Candlespan** when you use Angular, when a page should load only [the modules that it imports](using-modules.md), or when
traders must see that [a connection is lost](datafeed.md) and get the missing bars later. The others may do some of that too: we have
read what they say of themselves, and have not tested or measured them.

## What works differently

**Who loads the prices.** Lightweight Charts gets an array from you, and you write the code that fetches older bars
and live ones. Candlespan asks a [datafeed](datafeed.md) of yours for them, as Advanced Charts does. When the
connection is lost and your datafeed says so, the chart says "Not live", and it asks for the missing bars later.

**What you build.** With Lightweight Charts the buttons and menus around the chart are your work, and you decide all of them.
With Candlespan you pick modules, and you can write [your own](modules.md).

## Change to Candlespan

- **From Lightweight Charts:** begin with [your own bars in an array](javascript.md#show-your-own-bars), then write a
  [datafeed](datafeed.md). Its times are in seconds, and those of Candlespan are in milliseconds. If you have shifted
  them for a time zone, leave that out and set [`timezone`](options.md). Plugins have to be written again.
- **From Advanced Charts:** your datafeed stays, with [an adapter](tradingview.md). Saved layouts and drawings cannot be
  read. [Move a page over](tradingview.md#move-a-page-over) has the steps and says what else is lost.

## Where this comes from

- Lightweight Charts: its [documentation](https://tradingview.github.io/lightweight-charts/docs), its
  [plugins](https://tradingview.github.io/lightweight-charts/plugins), what it says about
  [time zones](https://tradingview.github.io/lightweight-charts/docs/time-zones), and its
  [license note](https://github.com/tradingview/lightweight-charts#license).
- Advanced Charts: its [introduction](https://www.tradingview.com/charting-library-docs/latest/introduction/), its
  [questions and answers](https://www.tradingview.com/charting-library-docs/latest/getting_started/Frequently-Asked-Questions/),
  and the [table of all three products](https://www.tradingview.com/free-charting-libraries/) of TradingView.
- KLineChart: its [README](https://github.com/klinecharts/KLineChart), its
  [introduction](https://klinecharts.com/en-US/guide/introduction), and the indicators and drawing tools in its code.
- Vela: its [README](https://github.com/LuxAlgo/Vela), its [NOTICE](https://github.com/LuxAlgo/Vela/blob/main/NOTICE), and its list of
  [drawing tools](https://github.com/LuxAlgo/Vela/blob/main/docs/user/drawing-tools.md).
- TradeCanvas: its [README](https://github.com/bonguynvan/tradecanvas), and its page about
  [moving from TradingView](https://tradecanvas.dev/docs/from-tradingview/).

Is something wrong or out of date? [Tell us](https://github.com/candlespan/candlespan/issues), and we correct it.

TradingView, Lightweight Charts, KLineChart, Vela and TradeCanvas are names or trademarks of their owners. Candlespan is not affiliated with
them and contains none of their code.
