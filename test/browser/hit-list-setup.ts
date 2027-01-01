import type { Page } from '@playwright/test';
import type { PickableThing } from '../helpers/pickable.ts';
import { nextFrame } from './chart-setup.ts';
import { heightOf, valueAt } from './hits-setup.ts';
import { ready } from './input-setup.ts';
import type { MountOptions } from './page.ts';

declare global {
  interface Window {
    /** Those of `stop`, which stands in front, and of `line`. */
    things: { stop: PickableThing[]; line: PickableThing[] };
    picks: ReturnType<Window['harness']['pickable']>[];
    heardInList(): string[]; // by both together, since the last call. Without keys
  }
}

export interface ListSetup {
  menu?: boolean; // of the line
  own?: boolean; // both in the second pane, at 50
  stops?: number; // at the same price
  options?: MountOptions;
}

/** A chart with a stop at a price, which is guarded, and a line 3 px below it. Returns the height between both. */
export async function mountBoth(
  page: Page,
  { menu, own = false, stops = 1, options }: ListSetup = {},
): Promise<number> {
  await ready(page, options);
  const show = async (stop: number, line: number) => {
    await page.evaluate(
      ({ stop, line, menu, own, stops }) => {
        const { pickable } = window.harness;
        const each = Array.from({ length: stops }, (_, i) => ({
          name: `stop ${i + 1}`,
          value: stop,
          title: `Stop ${i + 1}`,
          guarded: true,
        }));
        window.things = {
          stop: each,
          line: [{ name: 'line', value: line, title: 'Line', ...(menu !== undefined && { menu }) }],
        };
        // The one in front comes first in the list, wherever its module stands. A pane belongs to one module.
        const modules = own
          ? [pickable([...each, ...window.things.line], { own })]
          : [pickable(each, { order: 'front' }), pickable(window.things.line)];
        window.picks = modules;
        const heard: string[] = [];
        for (const { seen } of modules) {
          seen.push = (...told) => heard.push(...told.filter((text) => !text.startsWith('key')));
        }
        window.heardInList = () => heard.splice(0);
        window.chart.chart.update({ modules });
      },
      { stop, line, menu, own, stops },
    );
    await nextFrame(page);
  };
  const [stop, pane] = own ? [50, 1] : [105, 0];
  await show(stop, stop);
  const y = Math.round(await heightOf(page, stop, pane)) + 1;
  await show(stop, await valueAt(page, (await heightOf(page, stop, pane)) + 3, pane));
  return y;
}

export const list = (page: Page) =>
  page.getByRole('menu', { name: /^(Several things here|Kilka rzeczy w tym miejscu)$/ });
export const items = (page: Page) => list(page).getByRole('menuitem');
export const heardInList = (page: Page) => page.evaluate(() => window.heardInList());

/** Where the list is in the chart. */
export const placeOfList = (page: Page) =>
  list(page).evaluate((list) => {
    const origin = window.chart.canvas('base').getBoundingClientRect();
    const { left, top, right, bottom, height } = list.getBoundingClientRect();
    return {
      left: left - origin.left,
      top: top - origin.top,
      right: right - origin.left,
      bottom: bottom - origin.top,
      height,
    };
  });

/** A list picks nothing in its first half second. */
export const waitForPicks = (page: Page) => page.waitForTimeout(550);

export const chartHasFocus = (page: Page) =>
  page.evaluate(() => document.activeElement?.hasAttribute('aria-roledescription') ?? false);
