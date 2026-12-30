import type { Page } from '@playwright/test';
import type { Drawn } from '../../src/chart/pane-frame.ts';
import type { GrabLineOptions } from '../helpers/grab-line.ts';
import { nextFrame } from './chart-setup.ts';
import { at, ready } from './input-setup.ts';
import type { MountOptions } from './page.ts';

declare global {
  interface Window {
    line: ReturnType<Window['harness']['grabLine']>;
    pointerId: number; // of the last press
    browserMenus: boolean[]; // see watchMenus
  }
}

/** A chart with a line that can be moved, kept in window.line. */
export async function mountLine(
  page: Page,
  value: number,
  line: GrabLineOptions = {},
  options: MountOptions = {},
): Promise<void> {
  await ready(page, options);
  await page.evaluate(
    ({ value, line }) => {
      addEventListener('pointerdown', ({ pointerId }) => (window.pointerId = pointerId), { capture: true });
      window.line = window.harness.grabLine(value, line);
      window.chart.chart.update({ modules: [window.line] });
    },
    { value, line },
  );
  await nextFrame(page);
}

/** Converts with a frame of the last picture. Heights count from the top of the chart. */
const convert = (page: Page, to: 'y' | 'value', from: number, pane: number) =>
  page.evaluate(
    ({ to, from, pane }) => {
      const { drawn } = (window.chart.chart as unknown as { picture: { drawn: Drawn } }).picture;
      const { top } = drawn.layout.panes[pane]!;
      const frame = drawn.frames[pane]!;
      return to === 'y' ? top + frame.y(from) : frame.value(from - top);
    },
    { to, from, pane },
  );

export const heightOf = (page: Page, value: number, pane = 0) => convert(page, 'y', value, pane);
export const valueAt = (page: Page, y: number, pane = 0) => convert(page, 'value', y, pane);

export const seen = (page: Page) => page.evaluate(() => window.line.seen);

/** What the line heard, without the values: `drag, move, move, release`. */
export const heard = async (page: Page) => (await seen(page)).calls.map((call) => call.replace(/ -?\d+\.\d+/, ''));

/** Without the crosshair, which follows every pointer. */
export const view = async (page: Page) =>
  page.evaluate(() => {
    const { shown, manualRange } = (
      window.chart.chart as unknown as {
        viewState: { shown: { barWidth: number; rightOffset: number }; manualRange: unknown };
      }
    ).viewState;
    return { ...shown, manualRange };
  });

/** From now on every `contextmenu` is kept: whether the chart has prevented it. No test gets the menu of a browser. */
export async function watchMenus(page: Page) {
  await page.evaluate(() => {
    window.browserMenus = [];
    addEventListener('contextmenu', (event) => {
      window.browserMenus.push(event.defaultPrevented);
      event.preventDefault();
    });
  });
  /** Those since the last call. */
  return () => page.evaluate(() => window.browserMenus.splice(0));
}

/** What a browser sends for a menu, where a test cannot make it do that. */
export async function sendMenu(
  page: Page,
  x: number,
  y: number,
  init: { pointerType: string; ctrlKey?: true },
): Promise<void> {
  const [clientX, clientY] = await at(page, x, y);
  await page.evaluate(
    (init) => {
      const event = new PointerEvent('contextmenu', { bubbles: true, cancelable: true, composed: true, ...init });
      window.chart.canvas('overlay').dispatchEvent(event);
    },
    { ...init, clientX, clientY },
  );
}
