import { expect, type Frame, type Page } from '@playwright/test';
import type { ChartControls } from '../../src/chart/chart-controls.ts';
import type { ChartState } from '../../src/types.ts';
import type { MountOptions } from './page.ts';

declare global {
  interface Window {
    states: ChartState[];
  }
}

export async function open(page: Page): Promise<void> {
  await page.goto('/test/browser/page.html');
  await page.waitForFunction(() => window.harness);
}

/** Opens the page in a frame of a page that has a field of its own, `Outside`. */
export async function openFrame(page: Page): Promise<Frame> {
  await open(page);
  await page.evaluate(() => {
    document.body.appendChild(document.createElement('input')).ariaLabel = 'Outside';
    const frame = document.body.appendChild(document.createElement('iframe'));
    Object.assign(frame.style, { display: 'block', width: '900px', height: '560px' });
    frame.src = location.href;
  });
  const frame = (await (await page.waitForSelector('iframe')).contentFrame())!;
  await frame.waitForFunction(() => window.harness);
  return frame;
}

/** Opens the page with one chart, kept in window.chart. */
export async function mount(page: Page, options: MountOptions = {}): Promise<void> {
  await open(page);
  await page.evaluate((options) => void (window.chart = window.harness.mount(options)), options);
}

/** A chart in window.chart whose reports are kept in window.states. */
export async function mountReporting(page: Page, options: MountOptions = {}): Promise<void> {
  await open(page);
  await page.evaluate((options) => {
    window.states = [];
    const chart = { ...options.chart, onChange: (state: ChartState) => window.states.push(state) };
    window.chart = window.harness.mount({ ...options, chart });
  }, options);
}

/** The reports as "symbol/id of the info, status, live". */
export const reported = (page: Page) =>
  page.evaluate(() =>
    window.states.map((s) => `${s.symbol}/${s.info?.id ?? null} ${s.status} ${s.live ? 'live' : '-'}`),
  );

export function colored(page: Page, hex: string, layer: 'base' | 'overlay' = 'base'): Promise<number> {
  return page.evaluate(({ hex, layer }) => window.harness.count(window.chart.canvas(layer), hex), { hex, layer });
}

export async function expectCandles(page: Page): Promise<void> {
  await expect.poll(() => colored(page, '#00ff00'), { timeout: 10_000 }).toBeGreaterThan(0);
}

/** Records every text the overlay draws into window.texts. */
export async function recordTexts(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const texts: { text: string; x: number; y: number }[] = [];
    Object.assign(window, { texts });
    const original = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y) {
      texts.push({ text, x, y });
      original.call(this, text, x, y);
    };
  });
}

export async function countFrames(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const original = window.requestAnimationFrame.bind(window);
    Object.assign(window, { frameRequests: 0 });
    window.requestAnimationFrame = (callback) => {
      (window as unknown as { frameRequests: number }).frameRequests++;
      return original(callback);
    };
  });
}

/** Resolves once a frame requested before this call has been drawn. */
/** The button behind the rows of indicators in the main pane, and the list that it opens, with the buttons of each row. */
export const more = (page: Page) => page.locator('[data-part=legend-more]');
export const moreList = (page: Page) => page.locator('[data-part=legend-list]');

/** The mouse on a row of the legend, which lets it through to the chart. */
export async function overRow(page: Page, label: string, which: 'first' | 'last' = 'first'): Promise<void> {
  const { x, y } = (await page.locator('[data-part=legend-row]', { hasText: label })[which]().boundingBox())!;
  await page.mouse.move(x + 3, y + 5);
}

/** With the keyboard. An open one stays. Under a mouse there is none while every row fits: the buttons are in the rows then. */
export async function openList(page: Page): Promise<void> {
  if ((await moreList(page).count()) || !(await more(page).isVisible())) {
    return;
  }
  await more(page).focus();
  await page.keyboard.press('Enter');
}

export async function nextFrame(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
  });
}

/** Waits until the first load has heard that there is no older history, and until that is drawn: on a slow machine late. */
export async function firstHistory(page: Page): Promise<void> {
  const complete = () =>
    page.evaluate(() => (window.chart.chart as unknown as { loader: { complete: boolean } }).loader.complete);
  await expect.poll(complete).toBe(true);
  await nextFrame(page);
}

/** Calls a ChartControls method of window.chart and waits for the frame. */
export async function control<K extends keyof ChartControls>(
  page: Page,
  method: K,
  ...args: Parameters<ChartControls[K]>
): Promise<void> {
  await page.evaluate(
    ({ method, args }) => {
      const { controls } = window.chart.chart as unknown as { controls: Record<string, (...args: unknown[]) => void> };
      controls[method]!(...args);
    },
    { method, args: args as unknown[] },
  );
  await nextFrame(page);
}

/**
 * A browser without WebGL2. The canvas for the labels still works. Which kind of canvas has the shared context depends on
 * the browser, so this and the others here change both.
 */
export const noWebGl = (page: Page) =>
  page.addInitScript(() => {
    for (const { prototype } of [HTMLCanvasElement, OffscreenCanvas as unknown as typeof HTMLCanvasElement]) {
      const original = prototype.getContext;
      prototype.getContext = function (this: HTMLCanvasElement, ...args: Parameters<typeof original>) {
        return args[0] === 'webgl2' ? null : original.apply(this, args);
      } as typeof original;
    }
  });

/** Lets a test lose the shared context through window.sharedContext. */
export async function exposeContext(page: Page): Promise<void> {
  await page.addInitScript(() => {
    for (const { prototype } of [HTMLCanvasElement, OffscreenCanvas as unknown as typeof HTMLCanvasElement]) {
      const original = prototype.getContext;
      prototype.getContext = function (this: HTMLCanvasElement, ...args: Parameters<typeof original>) {
        const context = original.apply(this, args);
        if (args[0] === 'webgl2') {
          Object.assign(window, { sharedContext: context });
        }
        return context;
      } as typeof original;
    }
  });
}

/**
 * Loses the context of `exposeContext`, as a graphics driver does, and waits until the page has heard of it. The task after the
 * event, for a browser takes no restore before it has told everybody.
 */
export const loseContext = (page: Page) =>
  page.evaluate(async () => {
    const { sharedContext } = window as unknown as { sharedContext: WebGL2RenderingContext };
    // A lost context gives out no extension.
    const extension = sharedContext.getExtension('WEBGL_lose_context')!;
    const heard = (type: string) =>
      new Promise((resolve) => sharedContext.canvas.addEventListener(type, () => setTimeout(resolve), { once: true }));
    const restore = () => {
      const restored = heard('webglcontextrestored');
      extension.restoreContext();
      return restored;
    };
    Object.assign(window, { restore });
    const lost = heard('webglcontextlost');
    extension.loseContext();
    await lost;
  });

/** Brings back what `loseContext` has lost. */
export const restoreContext = (page: Page) =>
  page.evaluate(() => (window as unknown as { restore(): Promise<unknown> }).restore());

/** Breaks the shaders whose source contains `word`. */
export async function breakShader(page: Page, word: string): Promise<void> {
  await page.addInitScript((word) => {
    const original = WebGL2RenderingContext.prototype.shaderSource;
    WebGL2RenderingContext.prototype.shaderSource = function (shader, source) {
      original.call(this, shader, source.includes(word) ? source.replace('void main', 'broken main') : source);
    };
  }, word);
}

/** Every press from now on came at this time, in ms. On a busy machine two of them can be further apart than any double tap. */
export const pressAt = (page: Page, time: number) => pressAtClock(page, 1_000_000 + time); // no page here gets so old, so whatever is open was opened before

/** The same with a time of `performance.now()`. */
export const pressAtClock = (page: Page, time: number) =>
  page.evaluate(
    (time) => void Object.defineProperty(Event.prototype, 'timeStamp', { configurable: true, get: () => time }),
    time,
  );

/**
 * Repeats the last generated daily bar, as a feed does after subscribing.
 * Without it the next newer bar starts a gap repair.
 */
export async function confirmLive(page: Page): Promise<void> {
  await page.evaluate(() => window.chart.feed.emit(window.harness.generateBars(120, { step: 86_400_000 }).at(-1)!));
}
