import type { FrameLayout } from '../../../src/chart/frame-layout.ts';
import { paneFrames, type Drawn } from '../../../src/chart/pane-frame.ts';
import type { Scene } from '../../../src/drawings/chart/dragged.ts';
import type { Series } from '../../../src/drawings/chart/points.ts';
import { intervalMs } from '../../../src/interval.ts';
import type { Frame } from '../../../src/module-types.ts';
import { PriceAxis } from '../../../src/scale/price-axis.ts';
import { PRICES } from '../../../src/scale/scale-in-use.ts';
import { logarithm } from '../../../src/scales/logarithm.ts';
import { placesOf } from '../../../src/time/places.ts';
import type { Bar, Interval } from '../../../src/types.ts';
import { bar } from '../bars.ts';
import { themeOf } from '../fake-module.ts';

export const at = (text: string) => Date.parse(`${text}Z`);

export interface FrameOptions {
  interval?: Interval;
  timezone?: string;
  times?: readonly number[];
  older?: number; // so many bars in front
  logarithmic?: boolean;
  close?: number; // of all bars, 50 if it is missing
  barWidth?: number; // in CSS pixels, 10 if it is missing
  bars?: readonly Bar[]; // in place of all of these
  complete?: boolean; // no older bars are left
  fromSunday?: boolean;
}

const START = Date.UTC(2026, 11, 21); // a Monday

/** Bar 89 stands at x 445 and is 24 December, 17:00, bar 99 at x 545. 47.30 stands at y 190.5, and 50.80 at y 138. */
export const TIMES = Array.from({ length: 100 }, (_, i) => START + i * 3_600_000);

/** A plot of 600 by 300 with 10 px per bar, 5 bars free at the right, and the prices 40 to 60. */
export function drawnOf({
  interval = '1h',
  times = TIMES,
  older = 0,
  logarithmic = false,
  close = 50,
  barWidth = 10,
  bars: given,
}: FrameOptions = {}): Drawn {
  const step = intervalMs(interval);
  const bars =
    given ??
    [...Array.from({ length: older }, (_, i) => times[0]! - (older - i) * step), ...times].map((time) =>
      bar(time, close),
    );
  const axis = new PriceAxis({ min: 40, max: 60 }, 300, logarithmic ? logarithm : null);
  const visible = { from: Math.max(0, bars.length + 5 - 600 / barWidth), to: bars.length - 1 };
  const layout: FrameLayout = {
    view: { barWidth, rightOffset: 5 },
    width: 600,
    height: 300,
    visible,
    timeTicks: [],
    panes: [{ top: 0, height: 300, axis, ticks: [], format: String }],
    auto: axis.range,
    scale: PRICES,
  };
  const look = { bars, theme: themeOf('#000000'), bodyWidth: 7, wickWidth: 1, legendHeight: () => 0 };
  return { layout, panes: [{ layers: [] }], layers: [[]], frames: paneFrames(layout, look), labels: [], texts: [] };
}

export const frameOf = (options?: FrameOptions): Frame => drawnOf(options).frames[0]!;

export function sceneOf(options: FrameOptions = {}): Scene {
  const { interval = '1h', timezone = 'UTC', complete = false, fromSunday = false } = options;
  const frame = frameOf(options);
  const series: Series = { interval, timezone, tickSize: 0.01, complete, fromSunday };
  return { frame, series, places: placesOf(frame.bars, interval, timezone, series) };
}

/** The line from bar 89 at 47.30 to bar 99 at 50.80. */
export const LINE = [
  { time: TIMES[89]!, price: 47.3, interval: '1h' },
  { time: TIMES[99]!, price: 50.8, interval: '1h' },
] as const;
