import { expect, test } from '@playwright/test';
import { exposeContext, noWebGl, open } from './chart-setup.ts';

const red = [255, 0, 0, 255];
const blue = [0, 0, 255, 255];
const black = [0, 0, 0, 255];

test('draws rectangles with a top-left origin', async ({ page }) => {
  await open(page);
  const pixels = await page.evaluate(() => {
    const { createWebGlRenderer, DrawList } = window.harness;
    const target = document.createElement('canvas').getContext('2d')!;
    target.canvas.width = 100;
    target.canvas.height = 50;
    const list = new DrawList();
    list.rect(10, 5, 20, 10, 0xff0000ff);
    createWebGlRenderer().draw(target, 100, 50, 0xff000000, list);
    const points = [
      [10, 5],
      [29, 14],
      [9, 5],
      [30, 5],
      [10, 15],
    ] as const;
    return points.map(([x, y]) => [...target.getImageData(x, y, 1, 1).data]);
  });
  expect(pixels).toEqual([red, red, black, black, black]);
});

test('two targets of different size do not affect each other', async ({ page }) => {
  await open(page);
  const pixels = await page.evaluate(() => {
    const { createWebGlRenderer, DrawList } = window.harness;
    const renderer = createWebGlRenderer();
    const fill = (width: number, height: number, color: number) => {
      const target = document.createElement('canvas').getContext('2d')!;
      target.canvas.width = width;
      target.canvas.height = height;
      const list = new DrawList();
      list.rect(0, 0, width, height, color);
      renderer.draw(target, width, height, 0xff000000, list);
      return target;
    };
    const big = fill(300, 200, 0xff0000ff);
    const small = fill(100, 50, 0xffff0000);
    return [big.getImageData(299, 199, 1, 1), small.getImageData(99, 49, 1, 1)].map((image) => [...image.data]);
  });
  expect(pixels).toEqual([red, blue]);
});

// Chromium gives the canvas of the widest by the tallest chart a smaller drawing buffer and says nothing.
test('one wide and one tall target do not move what the next one shows', async ({ page }) => {
  await open(page);
  const rows = await page.evaluate(() => {
    const { createWebGlRenderer, DrawList } = window.harness;
    const renderer = createWebGlRenderer();
    const draw = (width: number, height: number) => {
      const target = document.createElement('canvas').getContext('2d')!;
      target.canvas.width = width;
      target.canvas.height = height;
      const list = new DrawList();
      list.rect(0, height - 10, width, 10, 0xff0000ff);
      renderer.draw(target, width, height, 0xff000000, list);
      const { data } = target.getImageData(width - 1, 0, 1, height);
      return Array.from({ length: height }, (_, y) => y).filter((y) => data[y * 4] === 255);
    };
    return [draw(5800, 600), draw(600, 5800), draw(200, 100), draw(5800, 600)].map((red) => [red[0], red.length]);
  });
  expect(rows).toEqual([
    [590, 10],
    [5790, 10],
    [90, 10],
    [590, 10],
  ]);
});

test('a target that the drawing buffer cannot hold throws', async ({ page }) => {
  await page.addInitScript(() => {
    const { get } = Object.getOwnPropertyDescriptor(WebGL2RenderingContext.prototype, 'drawingBufferWidth')!;
    Object.defineProperty(WebGL2RenderingContext.prototype, 'drawingBufferWidth', {
      get(this: WebGL2RenderingContext) {
        return Math.min(150, get!.call(this));
      },
    });
  });
  await open(page);
  const thrown = await page.evaluate(() => {
    const { createWebGlRenderer, DrawList } = window.harness;
    const renderer = createWebGlRenderer();
    const target = document.createElement('canvas').getContext('2d')!;
    return [100, 200, 100].map((width) => {
      try {
        renderer.draw(target, width, 50, 0xff000000, new DrawList());
        return null;
      } catch (error) {
        return (error as Error).message;
      }
    });
  });
  expect(thrown).toEqual([null, 'the chart is too large for this browser', null]);
});

test('targets that are drawn in turn do not resize the shared canvas', async ({ page }) => {
  await page.addInitScript(() => {
    Object.assign(window, { resizes: 0 });
    for (const { prototype } of [HTMLCanvasElement, OffscreenCanvas]) {
      for (const side of ['width', 'height'] as const) {
        const { get, set } = Object.getOwnPropertyDescriptor(prototype, side)!;
        Object.defineProperty(prototype, side, {
          get,
          set(value) {
            (window as unknown as { resizes: number }).resizes++;
            set!.call(this, value);
          },
        });
      }
    }
  });
  await open(page);
  const resizes = await page.evaluate(() => {
    const { createWebGlRenderer, DrawList } = window.harness;
    const renderer = createWebGlRenderer();
    const target = document.createElement('canvas').getContext('2d')!;
    const round = () => {
      for (const [width, height] of [
        [400, 100],
        [100, 300],
        [200, 200],
      ] as const) {
        renderer.draw(target, width, height, 0xff000000, new DrawList());
      }
      return (window as unknown as { resizes: number }).resizes;
    };
    return [round(), round()];
  });
  expect(resizes[1]).toBe(resizes[0]);
});

// Firefox reads each copy of an OffscreenCanvas back into memory: eight live charts had 6 frames per second. Why the others
// have no element is in graphics-process.spec.ts.
test('the picture is copied from a canvas element in Firefox only, and that is not on the page', async ({
  page,
  browserName,
}) => {
  await open(page);
  const source = await page.evaluate(() => {
    const { createWebGlRenderer, DrawList } = window.harness;
    const target = document.createElement('canvas').getContext('2d')!;
    let source: unknown;
    target.drawImage = (image: CanvasImageSource) => void (source = image);
    createWebGlRenderer().draw(target, 10, 10, 0xff000000, new DrawList());
    return source instanceof HTMLCanvasElement
      ? `element, on the page: ${source.isConnected}`
      : (source as object).constructor.name;
  });
  expect(source).toBe(browserName === 'firefox' ? 'element, on the page: false' : 'OffscreenCanvas');
});

test('draws more rectangles than the initial buffer holds', async ({ page }) => {
  await open(page);
  const result = await page.evaluate(() => {
    const { createWebGlRenderer, DrawList } = window.harness;
    const target = document.createElement('canvas').getContext('2d')!;
    target.canvas.width = 200;
    target.canvas.height = 100;
    const list = new DrawList();
    for (let y = 0; y < 100; y++) for (let x = 0; x < 200; x++) list.rect(x, y, 1, 1, 0xff0000ff);
    createWebGlRenderer().draw(target, 200, 100, 0xff000000, list);
    const { data } = target.getImageData(0, 0, 200, 100);
    let wrong = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] !== 255 || data[i + 1] !== 0 || data[i + 2] !== 0 || data[i + 3] !== 255) wrong++;
    }
    return { count: list.buffers.rect.count, wrong };
  });
  expect(result).toEqual({ count: 20_000, wrong: 0 });
});

test('restores after context loss', async ({ page }) => {
  await exposeContext(page);
  await open(page);
  const result = await page.evaluate(async () => {
    const { createWebGlRenderer, DrawList } = window.harness;
    const renderer = createWebGlRenderer();
    const gl = (window as unknown as { sharedContext: WebGL2RenderingContext }).sharedContext;
    const extension = gl.getExtension('WEBGL_lose_context')!;
    // The task after the event, for a browser takes no restore before it has told everybody.
    const heard = (type: string) =>
      new Promise((resolve) => gl.canvas.addEventListener(type, () => setTimeout(resolve), { once: true }));

    let restored = 0;
    let removed = 0;
    renderer.onRestore(() => restored++);
    renderer.onRestore(() => removed++)();

    const loss = heard('webglcontextlost');
    extension.loseContext();
    await loss;
    const lost = gl.isContextLost();
    const restore = heard('webglcontextrestored');
    extension.restoreContext();
    await restore;

    const target = document.createElement('canvas').getContext('2d')!;
    target.canvas.width = 20;
    target.canvas.height = 10;
    const list = new DrawList();
    list.rect(0, 0, 10, 10, 0xff0000ff);
    renderer.draw(target, 20, 10, 0xff000000, list);
    const pixels = [
      [5, 5],
      [15, 5],
    ].map(([x, y]) => [...target.getImageData(x!, y!, 1, 1).data]);
    return { lost, restored, removed, pixels };
  });
  expect(result).toEqual({ lost: true, restored: 1, removed: 0, pixels: [red, black] });
});

test('throws ChartError when WebGL2 is unavailable', async ({ page }) => {
  await noWebGl(page);
  await open(page);
  const code = await page.evaluate(() => {
    try {
      window.harness.createWebGlRenderer();
    } catch (error) {
      if (error instanceof window.harness.ChartError) return error.code;
    }
  });
  expect(code).toBe('webgl-unavailable');
});
