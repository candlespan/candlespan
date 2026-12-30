import type { Page } from '@playwright/test';
import type { Drawn } from '../../src/chart/pane-frame.ts';
import { nextFrame, open, recordTexts } from './chart-setup.ts';
import type { MountOptions } from './page.ts';

interface PercentOptions extends MountOptions {
  log?: boolean;
}

/** A chart in window.chart whose axis is in percent, by the module in window.scales. window.told has what onChange heard. */
export async function mountPercent(page: Page, { log, ...options }: PercentOptions = {}): Promise<void> {
  await recordTexts(page);
  await open(page);
  await page.evaluate(
    ({ options, log }) => {
      window.scales = window.harness.percentScale(log);
      window.told = [];
      const onChange = ({ priceLabels }: { priceLabels: string }) => window.told.push(priceLabels);
      window.chart = window.harness.mount({
        ...options,
        chart: { onChange, ...options.chart, modules: [window.scales] },
      });
    },
    { options, log },
  );
  await page.waitForFunction(() => window.chart.chart.state.status === 'ready');
  await nextFrame(page);
}

/**
 * Makes these changes one after the other, and reads the chart in the frame after each: the line that says since when, the
 * prices with plain spaces, what is written right of the plot with the tags last, and which bars were drawn.
 */
export const framesAfter = (page: Page, changes: ({ pan: number } | { emit: number } | null)[]) =>
  page.evaluate(async (changes) => {
    const { chart, feed, box } = window.chart;
    const { texts } = window as unknown as { texts: { text: string; x: number }[] };
    const { picture, controls } = chart as unknown as {
      picture: { drawn: Drawn; invalidate(): void };
      controls: { panBy(dx: number, dy: number): void };
    };
    const frames = [];
    for (const change of changes) {
      texts.length = 0;
      const { layout, frames: before } = picture.drawn;
      if (change && 'pan' in change) controls.panBy(change.pan * layout.view.barWidth, 0);
      else if (change) {
        const last = before[0]!.bars.at(-1)!;
        const close = change.emit;
        feed.emit({ time: last.time + 86_400_000, open: close, high: close, low: close, close });
      } else picture.invalidate();
      await new Promise(requestAnimationFrame);
      const { layout: now, frames: drawn } = picture.drawn;
      const { bars, from } = drawn[0]!;
      const textOf = (part: string) =>
        [...box.querySelectorAll(`[data-part=${part}]`)].map((each) => each.textContent!.replaceAll('\u00a0', ' '));
      const rows = [...box.querySelectorAll('[data-part=legend-row]')].map((row) =>
        [...row.children].map((each) => each.textContent!.replaceAll('\u00a0', ' ')),
      );
      frames.push({
        ...{
          rows: rows.map(([label]) => label),
          values: rows.map(([, value]) => value),
          change: rows.find(([label]) => label!.includes('%'))?.[1],
          legend: textOf('legend')[0]!,
          state: chart.state.priceLabels,
        },
        axis: texts.filter(({ x }) => x > now.width).map(({ text }) => text),
        ...{ first: bars[from]!, last: bars.at(-1)! },
      });
    }
    return frames;
  }, changes);

/** What a chart without a crosshair says in one frame. */
export const readFrame = async (page: Page) => (await framesAfter(page, [null]))[0]!;
