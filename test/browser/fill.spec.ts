import { expect, test } from '@playwright/test';
import { breakShader, exposeContext, loseContext, open, restoreContext } from './chart-setup.ts';

const black = [0, 0, 0, 255];
/** White at 0.5 on black. */
const isHalf = (value: number) => value === 127 || value === 128;

/** The window with what `exposeContext` adds. */
type Shared = { sharedContext: WebGL2RenderingContext };

test('an area to the pixel', async ({ page }) => {
  await open(page);
  const reds = await page.evaluate(() => {
    const { createWebGlRenderer, pane } = window.harness;
    const { painter, show } = pane(200, 100);
    painter.fill([0, 20, 200, 20], [0, 60, 200, 60], 'white', 0.5);
    const at = show(createWebGlRenderer());
    return Array.from({ length: 100 }, (_, y) => [...new Set(Array.from({ length: 200 }, (_, x) => at(x, y)[0]!))]);
  });
  for (const [y, values] of reds.entries()) {
    expect(values).toHaveLength(1);
    expect(y >= 20 && y < 60 ? isHalf(values[0]!) : values[0] === 0, `row ${y}`).toBe(true);
  }
});

for (const step of [7.3, 1, 0.5, 0.37]) {
  test(`no gap and nothing twice where pieces meet, a point every ${step} px`, async ({ page }) => {
    await open(page);
    const wrong = await page.evaluate((step) => {
      const { createWebGlRenderer, pane } = window.harness;
      const renderer = createWebGlRenderer();
      const count = Math.ceil(200 / step) + 1;
      const heights = [(x: number) => 50 + 30 * Math.sin(x / 9), (x: number) => 50 + 30 * Math.cos(x / 7)];
      const [one, other] = heights.map((y) => Array.from({ length: count }, (_, i) => [i * step, y(i * step)]));
      return [1, 1.1, 1.25, 1.5, 2, 2.625, 3].flatMap((dpr) => {
        const width = Math.round(200 * dpr);
        const height = Math.round(100 * dpr);
        const { painter, show } = pane(width, height, { width: 200, height: 100, dpr });
        painter.fill(one!.flat(), other!.flat(), 'white', 0.5);
        const at = show(renderer);
        /** Of a line in the middle of a column, in device pixels, and how far away from it a pixel is sure. */
        const edgeOf = (points: number[][], column: number) => {
          const place = (column + 0.5) / dpr / step;
          const i = Math.min(Math.floor(place), count - 2);
          const rise = points[i + 1]![1]! - points[i]![1]!;
          // The graphics card puts every corner on a grid, of 1/16 px or finer. Both directions count.
          return { y: (points[i]![1]! + rise * (place - i)) * dpr, unsure: 0.05 * (1 + Math.abs(rise / step)) };
        };
        const wrong: string[] = [];
        for (let x = 0; x < width; x++) {
          const edges = [edgeOf(one!, x), edgeOf(other!, x)];
          for (let y = 0; y < height; y++) {
            const [red] = at(x, y);
            const half = red === 127 || red === 128;
            // Close to an edge that grid decides, but also there a pixel is painted once or not at all.
            const sure = edges.every((edge) => Math.abs(y + 0.5 - edge.y) > edge.unsure);
            const between = (y + 0.5 - edges[0]!.y) * (y + 0.5 - edges[1]!.y) < 0;
            if ((red && !half) || (sure && half !== between)) wrong.push(`${dpr}: ${x}, ${y} is ${red}`);
          }
        }
        return wrong;
      });
    }, step);
    expect(wrong.slice(0, 10)).toEqual([]);
  });
}

test('two areas with a line in common cover each pixel once', async ({ page }) => {
  await open(page);
  const reds = await page.evaluate(() => {
    const { createWebGlRenderer, pane } = window.harness;
    const renderer = createWebGlRenderer();
    return [(_: number) => 50.5, (x: number) => 20.5 + (x / 200) * 59].map((y) => {
      const { painter, show } = pane(200, 100);
      const level = (y: (x: number) => number) => Array.from({ length: 26 }, (_, i) => [i * 8, y(i * 8)]).flat();
      painter.fill(
        level(() => 0),
        level(y),
        'white',
        0.5,
      );
      painter.fill(
        level(y),
        level(() => 100),
        'white',
        0.5,
      );
      const at = show(renderer);
      return [...new Set(Array.from({ length: 20_000 }, (_, i) => at(i % 200, Math.floor(i / 200))[0]!))];
    });
  });
  for (const values of reds) {
    expect(values).toHaveLength(1);
    expect(isHalf(values[0]!)).toBe(true);
  }
});

test('lines that cross: both sides are filled, none twice', async ({ page }) => {
  await open(page);
  const { values, painted, columns } = await page.evaluate(() => {
    const { createWebGlRenderer, pane } = window.harness;
    const { painter, show } = pane(100, 100);
    // 0.1 lower than whole numbers, or they would pass through the centers of pixels.
    painter.fill([0, 20.1, 100, 80.1], [0, 80.1, 100, 20.1], 'white', 0.5);
    const at = show(createWebGlRenderer());
    const hundred = Array.from({ length: 100 }, (_, i) => i);
    const reds = hundred.flatMap((y) => hundred.map((x) => at(x, y)[0]!)).filter(Boolean);
    const rows = (x: number) => hundred.filter((y) => at(x, y)[0]);
    return { values: [...new Set(reds)], painted: reds.length, columns: [10, 89, 49].map(rows) };
  });
  expect(values.filter((value) => !isHalf(value))).toEqual([]);
  expect(painted).toBe(3000);
  const rows = Array.from({ length: 48 }, (_, i) => 26 + i);
  expect(columns).toEqual([rows, rows, []]);
});

test('the fade follows the height, whatever the points are', async ({ page }) => {
  await open(page);
  const rows = await page.evaluate(() => {
    const { createWebGlRenderer, pane } = window.harness;
    const { painter, show } = pane(100, 100);
    const points = (y: (i: number) => number) => Array.from({ length: 21 }, (_, i) => [i * 5, y(i)]).flat();
    painter.fill(
      points((i) => (i % 2 ? 40 : 0)),
      points(() => 100),
      'white',
      1,
      { full: 0, none: 100 },
    );
    const at = show(createWebGlRenderer());
    return Array.from({ length: 100 }, (_, y) => Array.from({ length: 100 }, (_, x) => at(x, y)[0]!));
  });
  for (const [y, row] of rows.entries()) {
    const painted = row.filter(Boolean);
    expect(Math.max(...painted) - Math.min(...painted), `row ${y}`).toBeLessThanOrEqual(1);
  }
  for (const [y, expected] of [
    [49, 129],
    [99, 1],
  ] as const) {
    for (const red of rows[y]!) expect(Math.abs(red - expected)).toBeLessThanOrEqual(2);
  }
});

test('before `full` it has its opacity, and after `none` nothing is left', async ({ page }) => {
  await open(page);
  const [down, up, translucent] = await page.evaluate(() => {
    const { createWebGlRenderer, pane } = window.harness;
    const renderer = createWebGlRenderer();
    const rows = (opacity: number, fade: { full: number; none: number }) => {
      const { painter, show } = pane(20, 100);
      painter.fill([0, 0, 20, 0], [0, 100, 20, 100], 'white', opacity, fade);
      const at = show(renderer);
      return [10, 49, 50, 80].map((y) => at(10, y)[0]!);
    };
    return [rows(1, { full: 40, none: 60 }), rows(1, { full: 60, none: 40 }), rows(0.5, { full: 40, none: 60 })];
  });
  for (const [i, expected] of [255, 134, 121, 0].entries()) {
    expect(Math.abs(down![i]! - expected)).toBeLessThanOrEqual(2);
    expect(Math.abs(up![3 - i]! - expected)).toBeLessThanOrEqual(2);
  }
  expect(Math.abs(translucent![0]! - 127.5)).toBeLessThanOrEqual(2);
});

test('in the pane at a density of 1.5, and nothing outside of it', async ({ page }) => {
  await open(page);
  const [level, everywhere] = await page.evaluate(() => {
    const { createWebGlRenderer, pane } = window.harness;
    const renderer = createWebGlRenderer();
    return [
      [
        [0, 10, 60, 10],
        [0, 20, 60, 20],
      ],
      [
        [-50, -50, 500, -50],
        [-50, 500, 500, 500],
      ],
    ].map(([one, other]) => {
      const { painter, show } = pane(150, 135, { top: 30, width: 60, height: 30, dpr: 1.5 });
      painter.fill(one!, other!, 'white');
      const at = show(renderer);
      const painted: number[][] = [];
      for (let y = 0; y < 135; y++) for (let x = 0; x < 150; x++) if (at(x, y)[0]) painted.push([x, y]);
      const [xs, ys] = [0, 1].map((axis) => painted.map((pixel) => pixel[axis]!));
      return {
        count: painted.length,
        x: [Math.min(...xs!), Math.max(...xs!)],
        y: [Math.min(...ys!), Math.max(...ys!)],
      };
    });
  });
  expect(level).toEqual({ count: 1350, x: [0, 89], y: [60, 74] });
  expect(everywhere).toEqual({ count: 4050, x: [0, 89], y: [45, 89] });
});

test('later shapes cover earlier ones, whatever their kind, and an opaque color is exact', async ({ page }) => {
  await open(page);
  const { pixels, exact } = await page.evaluate(() => {
    const { createWebGlRenderer, pane } = window.harness;
    const renderer = createWebGlRenderer();
    const { painter, show } = pane(60, 20);
    painter.rect(0, 0, 60, 20, '#f00');
    painter.fill([0, 5, 60, 5], [0, 15, 60, 15], '#0f0');
    painter.rect(20, 0, 20, 20, '#00f');
    painter.fill([30, 5, 60, 5], [30, 15, 60, 15], '#ff0');
    const at = show(renderer);
    const one = pane(20, 20);
    one.painter.rect(0, 0, 20, 20, 'white');
    one.painter.fill([0, 0, 20, 0], [0, 20, 20, 20], '#12ab34');
    return {
      pixels: [at(5, 1), at(5, 10), at(21, 10), at(35, 10), at(35, 1), at(45, 10)],
      exact: one.show(renderer)(10, 10),
    };
  });
  const [red, green, blue, yellow] = [
    [255, 0, 0, 255],
    [0, 255, 0, 255],
    [0, 0, 255, 255],
    [255, 255, 0, 255],
  ];
  expect(pixels).toEqual([red, green, blue, yellow, blue, yellow]);
  expect(exact).toEqual([18, 171, 52, 255]);
});

test('after a lost context the same picture', async ({ page }) => {
  await exposeContext(page);
  await open(page);
  const before = await page.evaluate(() => {
    const { createWebGlRenderer, pane } = window.harness;
    const renderer = createWebGlRenderer();
    const { painter, show } = pane(100, 100);
    painter.rect(0, 0, 100, 20, '#f00');
    painter.fill([0, 40, 100, 40], [0, 60, 100, 60], '#0f0');
    const read = () => {
      try {
        const at = show(renderer);
        return [at(50, 10), at(50, 50), at(50, 80)];
      } catch (error) {
        return (error as Error).message;
      }
    };
    Object.assign(window, { read });
    return read();
  });
  const read = () => page.evaluate(() => (window as unknown as { read(): unknown }).read());
  await loseContext(page);
  const lost = await read();
  await restoreContext(page);
  const picture = [[255, 0, 0, 255], [0, 255, 0, 255], black];
  expect({ before, lost, after: await read() }).toEqual({
    before: picture,
    lost: expect.stringContaining('lost its graphics context'),
    after: picture,
  });
});

test('a page without fill compiles two programs, the first fill the third, a second fill none', async ({ page }) => {
  await open(page);
  const programs = await page.evaluate(() => {
    let programs = 0;
    const { createProgram } = WebGL2RenderingContext.prototype;
    WebGL2RenderingContext.prototype.createProgram = function () {
      programs++;
      return createProgram.call(this);
    };
    const { createWebGlRenderer, pane } = window.harness;
    const renderer = createWebGlRenderer();
    const { painter, show } = pane(20, 20);
    painter.rect(0, 0, 20, 20, '#f00');
    painter.line([0, 10, 20, 10], 2, '#0f0');
    return [0, 1, 2].map((fills) => {
      if (fills) painter.fill([0, 0, 20, 0], [0, 10, 20, 10], '#00f');
      show(renderer);
      return programs;
    });
  });
  expect(programs).toEqual([2, 3, 3]);
});

test('a shader of the strips that does not link is an error for strips, and candles and lines go on', async ({
  page,
}) => {
  await breakShader(page, 'in vec4 begin');
  await open(page);
  const result = await page.evaluate(() => {
    const { createWebGlRenderer, pane } = window.harness;
    const renderer = createWebGlRenderer();
    const draw = (fills: boolean) => {
      const { painter, show, canvas } = pane(20, 20);
      painter.rect(0, 0, 20, 20, '#f00');
      painter.line([0, 10, 20, 10], 2, '#0f0');
      if (fills) painter.fill([0, 0, 20, 0], [0, 10, 20, 10], '#00f');
      try {
        const at = show(renderer);
        return [at(10, 2), at(10, 10)];
      } catch (error) {
        return { message: (error as Error).message, painted: window.harness.painted(canvas) };
      }
    };
    return [draw(false), draw(true), draw(true), draw(false)];
  });
  const picture = [
    [255, 0, 0, 255],
    [0, 255, 0, 255],
  ];
  const failure = { message: 'the graphics driver rejected the shader', painted: 0 };
  expect(result).toEqual([picture, failure, failure, picture]);
});

test('whatever a module passes, the next chart is right', async ({ page }) => {
  await exposeContext(page);
  await open(page);
  const result = await page.evaluate(() => {
    const { createWebGlRenderer, pane } = window.harness;
    const renderer = createWebGlRenderer();
    const good = () => {
      const { painter, show, canvas } = pane(80, 60, { height: 40 });
      painter.rect(0, 0, 40, 60, '#f00');
      painter.fill([0, 10, 80, 30], [0, 60, 80, 60], '#0f0', 0.5, { full: 10, none: 50 });
      painter.line([0, 10, 80, 30], 4, '#0f0');
      show(renderer);
      return canvas.toDataURL();
    };
    const before = good();

    const { painter, show, list } = pane(200, 100, { height: 50 });
    const values = [NaN, Infinity, -Infinity, 1e300, -1e300, 1e39, -1e39, 1e12, -1e12, 0, 25, 1e-300];
    const green = 'rgba(0, 255, 0, 0.1)';
    for (const a of values) {
      for (const b of values) {
        // In every place: x, the heights of either line and the ends of the fade.
        painter.fill([a, b, b, a, 25, a, b, 25], [a, 5, b, b, 25, b, b, a], green);
        painter.fill([0, a, 100, b, 200, a], [0, b, 100, a, 200, 25], green);
        painter.fill([0, 0, 200, 0], [0, 50, 200, 50], green, 0.1, { full: a, none: b });
      }
    }
    for (let i = 0; i < 1000; i++) {
      painter.fill([i / 5, 0, i / 5 + 1, 50], [i / 5, 50, i / 5 + 1, 0], `rgba(${i % 256}, ${i >> 8}, 0, 0.5)`);
    }
    const at = show(renderer);
    let [inside, outside] = [0, 0];
    for (let y = 0; y < 100; y++) {
      for (let x = 0; x < 200; x++) {
        const [r, g, b] = at(x, y);
        if (!r && !g && !b) continue;
        if (y < 50) inside++;
        else outside++;
      }
    }
    const { words, stride, count } = list.buffers.strip;
    const floats = new Float32Array(words.buffer);
    let absurd = 0;
    for (let i = 0; i < count * stride; i++) {
      const field = i % stride;
      // The fade can be steep, the corners are never far away.
      if (field !== 4 && !(field > 6 ? Number.isFinite(floats[i]) : Math.abs(floats[i]!) < 1e5)) absurd++;
    }
    const error = (window as unknown as Shared).sharedContext.getError();
    return { same: good() === before, count: count > 1000, inside: inside > 1000, outside, absurd, error };
  });
  expect(result).toEqual({ same: true, count: true, inside: true, outside: 0, absurd: 0, error: 0 });
});
