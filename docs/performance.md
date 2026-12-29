# Performance

What we have measured, and what not. Measure with your own page before you rely on it.

- **Machine:** a Mac with an Apple M5, 10 cores and 24 GB, macOS 27.2, on 2026-12-29. Other programs kept all cores busy, so on an idle machine expect shorter times.
- **Browsers:** Chromium 161 (two runs, two pixels of the screen per CSS pixel) and Firefox 162 (two runs, one pixel), both as Playwright ships them.
- **Chart:** 1600 × 900 CSS pixels, 100,000 bars loaded and 5,000 of them visible. That is more than a trader can see at once, because zooming stops at about 3,000 at this width. The bars are in memory, so no network is in the numbers.

"Time" is what JavaScript needs for one frame. 95 of 100 frames were at least as fast. The
two numbers are the best and the worst run. A frame on a screen with 60 Hz has 16.7 ms.
A chart draws only when something has changed, so eight charts with 10 prices per second draw
10 times per second and not 60.

| | Chromium | Firefox |
|---|---|---|
| Moving a chart with candles only | 59 to 60 frames per second, 2.6 to 4.4 ms | 57 to 58, 6 to 7 ms |
| Moving a chart with volume, SMA, EMA, RSI and MACD | 59, 7 to 11 ms | 59 to 60, 6 to 9 ms |
| A new price in that chart | 8 to 11 ms | 7 to 14 ms |
| A new bar in that chart | 8 to 9 ms | 8 to 18 ms |
| A new price, with four indicators of your own that calculate the same | 37 to 48 ms | 28 to 39 ms |
| Eight charts of 1,000 bars on one page, each with 10 prices per second. The time is for drawing only | the page runs at 60 frames per second, 12 ms | 51 to 60, 20 to 28 ms |

- **Firefox was slow once.** In one of six earlier runs it moved the chart with candles only at 1 frame per second and drew the eight charts at 3, and right after that it was as fast as in the others. We do not know why. It did not happen again in 24 more rounds of these two.
- **Many charts that all change in every frame are slower in Firefox.** All charts of a page share one WebGL context, because browsers allow only a few, and each picture is copied out of it. With pictures of 2,000 candles and nothing else, 8 of them reached 43 to 59 frames per second, 12 reached 28 to 46, and 16 reached 26 to 40.
- **Firefox needs a graphics card for this.** Without one, as in a headless browser, the same 8 pictures reached 6 frames per second.
- **An indicator of your own is calculated over all bars again with each new price**, so its time grows with the loaded bars. A chart that has loaded 1,000 bars has far less to do than the one above. Several prices between two frames count once.
- **Ours calculate only the newest bars with a new price or a new bar**, except `zigzag` and `correlation`. They need all bars once more when older ones load or go, after a reload, and when an older bar changes. While the newest bar is in view, a chart keeps about 50,000: see [`view.maxBars`](options.md#look-and-input).

## Not measured

- More than 100,000 bars, more than four indicators with the volume, and more than eight charts.
- Safari, Firefox before version 162, phones, Windows, Linux, and computers with a slow graphics card.
- Memory, the time until the first picture, and hours of running.
- Drawings, alerts, compared symbols and volume profiles.

## Repeat it

In a copy of the repository, with Node 22.18 or newer:

```sh
npm install
npx playwright install chromium firefox
npm run perf -- chart chromium
npm run perf -- chart firefox
```

Each opens a window for about a minute, which has to stay in front, and prints its numbers
as JSON. `jsP95` is the time above. The scenarios are in
`test/perf/scenarios.ts`.
How much code each part adds to your page is in the [README](../README.md).
