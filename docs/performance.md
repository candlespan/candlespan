# Performance

Measured on a Mac with an Apple M5, in Chromium 161 and Firefox 162, with a chart of
1600 × 900 pixels, 100,000 bars loaded and 5,000 of them visible. That is more than a trader
can see at once. Measure with your own page before you rely on it.

The time is what JavaScript needs for one frame, and 95 of 100 frames were at least as fast.
A frame on a screen with 60 Hz has 16.7 ms. A chart draws only when something has changed.

|                                                                        | Chromium                                  | Firefox               |
| ---------------------------------------------------------------------- | ----------------------------------------- | --------------------- |
| Moving a chart with candles only                                       | 59 to 60 frames per second, 2.6 to 4.4 ms | 57 to 58, 6 to 7 ms   |
| Moving a chart with volume, SMA, EMA, RSI and MACD                     | 59, 7 to 11 ms                            | 59 to 60, 6 to 9 ms   |
| A new price in that chart                                              | 8 to 11 ms                                | 7 to 14 ms            |
| A new bar in that chart                                                | 8 to 9 ms                                 | 8 to 18 ms            |
| A new price, with four indicators of your own that calculate the same  | 37 to 48 ms                               | 28 to 39 ms           |
| Eight charts of 1,000 bars on one page, each with 10 prices per second | 60 frames per second, 12 ms               | 51 to 60, 20 to 28 ms |

## Good to know

- **An indicator of your own is calculated over all bars again with each new price**, so its
  time grows with the loaded bars. Ours calculate only the newest bars, except `zigzag` and `correlation`.
- **More than eight charts that change in every frame are slower in Firefox.** The charts of a
  page share one WebGL context, and each picture is copied out of it.
- **A graphics card matters.** Without one, as in a headless browser, drawing is much slower.
- **Without WebGL2 a chart draws on a 2D canvas**, and also while the browser has lost its graphics context.
  The picture is the same but for the edges of lines and areas. Lines and areas of thousands of visible bars take longer.
- While the newest bar is in view, a chart keeps about 50,000: see [`view.maxBars`](options.md#look-and-input).

Not measured yet: Safari, phones, Windows and Linux, memory, and the time until the first picture.

## Repeat it

In a copy of the repository, with Node 22.18 or newer:

```sh
npm install
npx playwright install chromium firefox
npm run perf -- chart chromium
npm run perf -- chart firefox
```

Each opens a window for about a minute, which has to stay in front, and prints its numbers
as JSON. `jsP95` is the time above.

How much code each part adds to your page is in the [README](../README.md).
