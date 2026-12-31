import { expect, test } from '@playwright/test';
import { exposeContext, open } from './chart-setup.ts';

/** The window with what `exposeContext` adds. */
type Shared = { sharedContext: WebGL2RenderingContext };

for (const [name, step] of [
  ['8 pixels per point', 8],
  ['2 points per pixel', 0.5],
] as const) {
  test(`a translucent line has one color along its whole length, ${name}`, async ({ page }) => {
    await open(page);
    const { rows, brightest } = await page.evaluate((step) => {
      const { createWebGlRenderer, pane } = window.harness;
      const renderer = createWebGlRenderer();
      const white = 'rgba(255, 255, 255, 0.5)';
      const points = (y: (i: number) => number) =>
        Array.from({ length: 200 / step + 1 }, (_, i) => [i * step, y(i)]).flat();
      const level = pane(200, 100);
      level.painter.line(
        points(() => 50),
        3,
        white,
      );
      const at = level.show(renderer);
      // From the middle of the line to its soft edge.
      const rows = [50, 51].map((y) => [...new Set(Array.from({ length: 200 }, (_, x) => at(x, y)[0]!))]);
      const sharp = pane(200, 100);
      sharp.painter.line(
        points((i) => 50 + (i % 2 ? 20 : -20)),
        3,
        white,
      );
      const corner = sharp.show(renderer);
      let brightest = 0;
      for (let y = 0; y < 100; y++) {
        for (let x = 0; x < 200; x++) {
          brightest = Math.max(brightest, corner(x, y)[0]!);
        }
      }
      return { rows, brightest };
    }, step);
    for (const [i, expected] of [127.5, 63.75].entries()) {
      expect(rows[i]).toHaveLength(1);
      expect(Math.abs(rows[i]![0]! - expected)).toBeLessThan(2);
    }
    expect([127, 128]).toContain(brightest);
  });
}

test('a line has as much ink as the path of a canvas, however many points it has', async ({ page }) => {
  await open(page);
  const ratios = await page.evaluate(() => {
    const { createWebGlRenderer, pane } = window.harness;
    const renderer = createWebGlRenderer();
    return [100, 1000, 5000].flatMap((count) =>
      [1.5, 2].map((width) => {
        const points = Array.from({ length: count + 1 }, (_, i) => {
          const x = (i / count) * 1000;
          return [x, 100 + 60 * Math.sin(x / 60) + 4 * Math.sin(x / 3)];
        });
        const { painter, show } = pane(1000, 200);
        painter.line(points.flat(), width, 'white');
        const at = show(renderer);
        const path = document.createElement('canvas').getContext('2d')!;
        Object.assign(path.canvas, { width: 1000, height: 200 });
        Object.assign(path, { lineWidth: width, lineJoin: 'round', lineCap: 'round', strokeStyle: 'white' });
        for (const [x, y] of points) {
          path.lineTo(x!, y!);
        }
        path.stroke();
        const { data } = path.getImageData(0, 0, 1000, 200);
        let [ours, theirs] = [0, 0];
        for (let y = 0; y < 200; y++) {
          for (let x = 0; x < 1000; x++) {
            ours += at(x, y)[0]!;
            theirs += data[(y * 1000 + x) * 4 + 3]!;
          }
        }
        return ours / theirs;
      }),
    );
  });
  for (const ratio of ratios) {
    expect(Math.abs(ratio - 1)).toBeLessThan(0.05);
  }
});

test('lines of different colors that cross are blended in their order', async ({ page }) => {
  await open(page);
  const pixels = await page.evaluate(() => {
    const { createWebGlRenderer, pane } = window.harness;
    const { painter, show } = pane(100, 100);
    painter.line([0, 20, 50, 20, 100, 20], 10, '#f00');
    painter.line([20, 0, 20, 50, 20, 100], 10, '#0f0');
    painter.line([60, 0, 60, 50, 60, 100], 10, 'rgba(0, 0, 255, 0.5)');
    painter.line([0, 80, 50, 80, 100, 80], 10, 'rgba(255, 0, 0, 0.5)');
    const at = show(createWebGlRenderer());
    return [
      [40, 20],
      [20, 20],
      [20, 50],
      [60, 20],
      [60, 50],
      [60, 80],
      [90, 80],
      [90, 50],
    ].map(([x, y]) => at(x!, y!));
  });
  const expected = [
    [255, 0, 0],
    [0, 255, 0],
    [0, 255, 0],
    [127.5, 0, 127.5],
    [0, 0, 127.5],
    [127.5, 0, 63.75],
    [127.5, 0, 0],
    [0, 0, 0],
  ];
  for (const [i, color] of expected.entries()) {
    for (const [channel, value] of color.entries()) {
      expect(Math.abs(pixels[i]![channel]! - value)).toBeLessThan(value % 255 ? 2 : 0.1);
    }
  }
});

test('the page never shines through, wherever lines and translucent shapes are', async ({ page }) => {
  await open(page);
  const open255 = await page.evaluate(() => {
    const { createWebGlRenderer, pane } = window.harness;
    const renderer = createWebGlRenderer();
    return [1, 1.5, 2].map((dpr) => {
      const { painter, show } = pane(100 * dpr, 90 * dpr, { top: 30, width: 60, height: 30, dpr });
      painter.rect(5, 5, 20, 20, 'rgba(255, 0, 0, 0.3)');
      painter.line([0, 0, 60, 0, 60, 30, 0, 30, 0, 0], 5, 'rgba(0, 255, 0, 0.4)');
      painter.line([-20, 10, 30, 45, 80, -10], 3, 'white');
      painter.line([10, 20, 50, 25], 1.3, 'rgba(0, 0, 255, 0.7)');
      painter.rect(30, 0, 40, 40, 'rgba(255, 0, 0, 0.3)');
      painter.line([59.7, -5, 59.2, 15, 59.9, 35], 0.4, 'rgba(255, 255, 0, 0.1)');
      const at = show(renderer);
      let translucent = 0;
      for (let y = 0; y < 90 * dpr; y++) {
        for (let x = 0; x < 100 * dpr; x++) {
          if (at(x, y)[3] !== 255) {
            translucent++;
          }
        }
      }
      return translucent;
    });
  });
  expect(open255).toEqual([0, 0, 0]);
});

for (const failure of ['throws', 'loses the context'] as const) {
  test(`a draw that ${failure} in the middle of a line leaves no half of it, and the next chart right`, async ({
    page,
  }) => {
    await exposeContext(page);
    await open(page);
    const { before, broken, after } = await page.evaluate(async (failure) => {
      const { createWebGlRenderer, onCanvas, pane, painted } = window.harness;
      const renderer = createWebGlRenderer();
      const gl = (window as unknown as Shared).sharedContext;
      const extension = gl.getExtension('WEBGL_lose_context')!;
      const picture = () => {
        const { painter, show, canvas } = pane(60, 60);
        painter.rect(0, 0, 60, 20, 'rgba(255, 0, 0, 0.5)');
        painter.line([0, 30, 30, 40, 60, 30], 4, 'rgba(0, 255, 0, 0.5)');
        show(renderer);
        return canvas.toDataURL();
      };
      const before = picture();

      const original = gl.drawArraysInstanced;
      const broken: { message: string; painted: number; isWhole: boolean }[] = [];
      // At the first, second and third draw call: the rectangle and both steps of the line.
      for (const at of [1, 2, 3]) {
        const restored = new Promise<void>((resolve) => renderer.onRestore(resolve));
        // The task after the event, for a browser takes no restore before it has told everybody.
        const lost = new Promise((resolve) =>
          gl.canvas.addEventListener('webglcontextlost', () => setTimeout(resolve), { once: true }),
        );
        let calls = 0;
        gl.drawArraysInstanced = (...args) => {
          if (++calls !== at) {
            return original.apply(gl, args);
          }
          if (failure === 'throws') {
            throw new Error('boom');
          }
          original.apply(gl, args);
          extension.loseContext();
        };
        const scene = () => {
          const made = pane(60, 60);
          made.painter.rect(0, 0, 60, 60, 'red');
          made.painter.line([0, 0, 30, 60, 60, 0], 20, 'rgba(0, 0, 255, 0.9)');
          return made;
        };
        const { show, canvas } = scene();
        const whole = scene();
        whole.show(onCanvas);
        let message = '';
        try {
          show(renderer);
        } catch (error) {
          message = (error as Error).message;
        }
        const isWhole = canvas.toDataURL() === whole.canvas.toDataURL();
        broken.push({ message, painted: painted(canvas), isWhole });
        gl.drawArraysInstanced = original;
        if (failure === 'loses the context') {
          await lost;
          extension.restoreContext();
          await restored;
        }
      }
      return { before, broken, after: picture() };
    }, failure);
    // Without the context the whole picture is drawn on the canvas itself.
    const expected =
      failure === 'throws'
        ? { message: 'boom', painted: 0, isWhole: false }
        : { message: '', painted: 3600, isWhole: true };
    expect(broken).toEqual([1, 2, 3].map(() => expected));
    expect(after).toBe(before);
  });
}
