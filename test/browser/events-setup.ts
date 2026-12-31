import type { Page } from '@playwright/test';
import type { EventsApi } from '../../src/events.ts';
import type { AnyOptions } from '../../src/events/options.ts';
import type { AnyModule, Frame, Painter } from '../../src/module-types.ts';
import { nextFrame } from './chart-setup.ts';
import { ready } from './input-setup.ts';
import type { MountOptions } from './page.ts';

declare global {
  interface Window {
    /** The frame that was drawn last, from a layer beside that of the events. */
    probed: Frame;
  }
}

export const DAY = 86_400_000;
/** As a page without types has it. */
export interface AnyEvents extends Omit<EventsApi<string>, 'update'> {
  update(options: AnyOptions): void;
}

/** The first of the made-up daily bars. */
export const FIRST = Date.UTC(2026, 0, 1);

export interface Beside {
  /** Of the main pane, or another type of chart. */
  scale?: 'percent' | 'logarithm' | 'heikin-ashi' | undefined;
  /** At this price something else can be pressed, behind the events. */
  line?: number;
  polish?: boolean;
}

/** A chart with 60 px for each bar, so that marks on two bars do not meet, and with a context menu. */
export async function mountEvents(
  page: Page,
  options: AnyOptions,
  mount: MountOptions = {},
  beside: Beside = {},
): Promise<void> {
  await ready(page, { ...mount, chart: { view: { barWidth: 60, rightBars: 1 }, ...mount.chart } });
  await page.evaluate(
    ({ options, scale, line, polish }) => {
      const { chartTypes, contextMenu, events, language, logScale, percentScale, pickable, pl } = window.harness;
      const probe: AnyModule = {
        name: 'probe',
        attach: (chart) =>
          void chart.main.addLayer({ draw: (_: Painter, frame: Frame) => void (window.probed = frame) }),
      };
      const { candles, chartType, heikinAshi } = chartTypes;
      const modules: AnyModule[] =
        scale === 'percent'
          ? [percentScale()]
          : scale === 'logarithm'
            ? [logScale()]
            : scale
              ? [chartType({ available: [candles, heikinAshi], initial: 'heikin-ashi' })]
              : [];
      if (line !== undefined) {
        modules.push(pickable([{ name: 'line', value: line, title: 'Line' }]));
      }
      if (polish) {
        modules.push(language(pl));
      }
      window.chart.chart.update({ modules: [...modules, events(options as never) as AnyModule, contextMenu(), probe] });
    },
    { options, ...beside },
  );
  await nextFrame(page);
}

/** What has just opened hears of no press for half a second. */
export const settled = (page: Page) => page.waitForTimeout(550);

export async function api<Result, Given = undefined>(
  page: Page,
  call: (events: AnyEvents, given: Given) => Result,
  given?: Given,
): Promise<Awaited<Result>> {
  const result = await page.evaluate(`(${call})(window.chart.chart.modules.events, ${JSON.stringify(given)})`);
  // Only what has been drawn can be pressed.
  await nextFrame(page);
  return result as Awaited<Result>;
}

/** Where a bar and a price stand in the plot. */
export async function placeOf(
  page: Page,
  back: number,
  price = 0,
): Promise<{ x: number; y: number; height: number; time: number }> {
  await nextFrame(page);
  return page.evaluate(
    ({ back, price }) => {
      const { bars, x, y, height } = window.probed;
      const index = bars.length - 1 - back;
      return { x: x(index), y: y(price), height, time: bars[index]!.time };
    },
    { back, price },
  );
}

/** The close of a bar, counted from the newest one. */
export const closeOf = (page: Page, back: number) =>
  page.evaluate((back) => window.probed.bars.at(-1 - back)!.close, back);

/** How many pixels in a square around a point have this color. */
export async function painted(page: Page, { x, y }: { x: number; y: number }, hex: string, half = 12): Promise<number> {
  await nextFrame(page);
  return page.evaluate(
    ({ x, y, hex, half }) => {
      const canvas = window.chart.canvas('base');
      const size = Math.round(2 * half * devicePixelRatio);
      const { data } = canvas
        .getContext('2d')!
        .getImageData((x - half) * devicePixelRatio, (y - half) * devicePixelRatio, size, size);
      const wanted = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
      let found = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (wanted.every((channel, at) => Math.abs(data[i + at]! - channel) < 8)) {
          found++;
        }
      }
      return found;
    },
    { x, y, hex, half },
  );
}
