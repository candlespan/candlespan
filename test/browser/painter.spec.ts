import { expect, test } from '@playwright/test';
import { breakShader, exposeContext, loseContext, open, restoreContext } from './chart-setup.ts';

const black = [0, 0, 0, 255];

/** The window with what `exposeContext` adds. */
type Shared = { sharedContext: WebGL2RenderingContext };

test('nothing leaves the pane', async ({ page }) => {
  await open(page);
  const found = await page.evaluate(() => {
    const { createWebGlRenderer, pane } = window.harness;
    const renderer = createWebGlRenderer();
    return [1, 1.5].map((dpr) => {
      const width = 100 * dpr;
      const height = 90 * dpr;
      // The pane has something above, below and right of it.
      const paint = (draw: (painter: ReturnType<typeof pane>['painter']) => void) => {
        const { painter, show } = pane(width, height, { top: 30, width: 60, height: 30, dpr });
        draw(painter);
        const at = show(renderer);
        const count = { inside: 0, outside: 0 };
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            if (at(x, y)[0]) count[x < 60 * dpr && y >= 30 * dpr && y < 60 * dpr ? 'inside' : 'outside']++;
          }
        }
        return count;
      };
      return [
        paint((painter) => painter.rect(-50, -50, 500, 500, 'red')),
        paint((painter) => painter.line([-50, -20, 200, 50, 30, -40, 30, 200], 8, 'red')),
        // Runs along the edges, so half of its width and its round ends are outside.
        paint((painter) => painter.line([0, 0, 60, 0, 60, 30, 0, 30, 0, 0], 20, 'red')),
      ];
    });
  });
  for (const [i, counts] of found.entries()) {
    expect(counts.map((count) => count.outside)).toEqual([0, 0, 0]);
    expect(counts[0]!.inside).toBe([1800, 4050][i]);
    expect(counts[1]!.inside).toBeGreaterThan(200);
    expect(counts[2]!.inside).toBeGreaterThan(1000);
  }
});

test('a line is smooth and as wide as asked', async ({ page }) => {
  await open(page);
  const { diagonal, covered, flat } = await page.evaluate(() => {
    const { createWebGlRenderer, pane } = window.harness;
    const renderer = createWebGlRenderer();
    const draw = (points: number[], width: number) => {
      const { painter, show } = pane(100, 100);
      painter.line(points, width, 'white');
      const at = show(renderer);
      return (x: number, y: number) => at(x, y)[0]! / 255;
    };
    const hundred = Array.from({ length: 100 }, (_, i) => i);
    const diagonal = draw([0, 0, 100, 100], 2);
    const level = draw([10, 50, 90, 50], 4);
    return {
      diagonal: hundred.map((x) => diagonal(x, 50)),
      // Slightly off 45 degrees, so that the rows cut the line at every place between two pixels.
      covered: [0.5, 1, 2, 5].map((width) => {
        const at = draw([0, 0, 100, 97], width);
        const rows = hundred.slice(10, 87);
        return rows.reduce((sum, y) => hundred.reduce((sum, x) => sum + at(x, y), sum), 0) / rows.length;
      }),
      flat: hundred.flatMap((y) => (level(50, y) ? [[y, level(50, y)]] : [])),
    };
  });
  expect(diagonal.some((value) => value > 0.1 && value < 0.9)).toBe(true);
  expect(Math.max(...diagonal)).toBe(1);
  for (const [i, width] of [0.5, 1, 2, 5].entries()) {
    const expected = (width * Math.hypot(100, 97)) / 97;
    expect(Math.abs(covered[i]! / expected - 1)).toBeLessThan(0.05);
  }
  expect(flat).toEqual([48, 49, 50, 51].map((y) => [y, 1]));
});

test('the ends and joints of a line are round', async ({ page }) => {
  await open(page);
  const reds = await page.evaluate(() => {
    const { createWebGlRenderer, pane } = window.harness;
    const { painter, show } = pane(100, 100);
    painter.line([20, 80, 20, 20, 80, 20], 20, 'red');
    const at = show(createWebGlRenderer());
    // Beyond the end and at the outer side of the corner: first straight on, then diagonally as far on both axes.
    return [
      [20, 88],
      [26, 86],
      [12, 88],
      [20, 91],
      [20, 12],
      [14, 14],
      [11, 11],
    ].map(([x, y]) => at(x!, y!)[0]);
  });
  expect(reds).toEqual([255, 255, 0, 0, 255, 255, 0]);
});

test('50% white over black is gray', async ({ page }) => {
  await open(page);
  const pixels = await page.evaluate(() => {
    const { createWebGlRenderer, pane } = window.harness;
    const { painter, show } = pane(100, 100);
    painter.rect(0, 0, 50, 50, 'rgba(255, 255, 255, 0.5)');
    painter.line([0, 75, 100, 75], 10, '#ffffff80');
    const at = show(createWebGlRenderer());
    return [at(25, 25), at(50, 75)];
  });
  for (const [r, g, b, a] of pixels) {
    for (const channel of [r!, g!, b!]) expect([127, 128]).toContain(channel);
    expect(a).toBe(255);
  }
});

test('an opaque color is exact', async ({ page }) => {
  await open(page);
  const pixels = await page.evaluate(() => {
    const { createWebGlRenderer, pane } = window.harness;
    const { painter, show } = pane(100, 100);
    painter.rect(0, 0, 100, 100, 'white');
    painter.rect(0, 0, 50, 50, '#12ab34');
    painter.line([0, 75, 100, 75], 10, '#12ab34');
    const at = show(createWebGlRenderer());
    return [at(0, 0), at(49, 49), at(50, 75), at(50, 50)];
  });
  const exact = [18, 171, 52, 255];
  expect(pixels).toEqual([exact, exact, exact, [255, 255, 255, 255]]);
});

test('later shapes cover earlier ones, whatever their kind', async ({ page }) => {
  await open(page);
  const pixels = await page.evaluate(() => {
    const { createWebGlRenderer, pane } = window.harness;
    const { painter, show } = pane(60, 20);
    painter.rect(0, 0, 60, 20, '#f00');
    painter.line([0, 10, 60, 10], 10, '#0f0');
    painter.rect(20, 0, 20, 20, '#00f');
    painter.line([30, 10, 60, 10], 10, '#ff0');
    const at = show(createWebGlRenderer());
    return [at(5, 1), at(5, 10), at(21, 10), at(35, 10), at(35, 1), at(45, 10)];
  });
  const [red, green, blue, yellow] = [
    [255, 0, 0, 255],
    [0, 255, 0, 255],
    [0, 0, 255, 255],
    [255, 255, 0, 255],
  ];
  expect(pixels).toEqual([red, green, blue, yellow, blue, yellow]);
});

test('lines come back after a lost context', async ({ page }) => {
  await exposeContext(page);
  await open(page);
  const before = await page.evaluate(() => {
    const { createWebGlRenderer, pane } = window.harness;
    const renderer = createWebGlRenderer();
    const { painter, show } = pane(100, 100);
    painter.rect(0, 0, 100, 20, '#f00');
    painter.line([0, 50, 100, 50], 10, '#0f0');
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

test('a line of 10,000 points draws', async ({ page }) => {
  await open(page);
  const wrong = await page.evaluate(() => {
    const { createWebGlRenderer, pane } = window.harness;
    const { painter, show } = pane(1000, 200);
    const y = (x: number) => 100 + 80 * Math.sin(x / 50);
    painter.line(
      Float64Array.from({ length: 20_000 }, (_, i) => (i % 2 ? y((i - 1) / 20) : i / 20)),
      2,
      '#0f0',
    );
    const at = show(createWebGlRenderer());
    // In every column the line is where it belongs and nowhere else.
    return Array.from({ length: 1000 }, (_, x) => x).filter((x) => {
      const middle = y(x + 0.5);
      if (at(x, Math.floor(middle))[1] !== 255) return true;
      return Array.from({ length: 200 }, (_, row) => row).some(
        (row) => Math.abs(row + 0.5 - middle) > 6 && at(x, row)[1],
      );
    });
  });
  expect(wrong).toEqual([]);
});

test('a color is read with its alpha, and one that cannot be painted throws', async ({ page }) => {
  await open(page);
  const { colors, thrown, frames, again, reads } = await page.evaluate(() => {
    let reads = 0;
    const { supports } = CSS;
    CSS.supports = (...args: string[]) => {
      reads++;
      return supports.apply(CSS, args as [string]);
    };
    const color = window.harness.cssColors();
    const colors = [
      '#12ab34',
      'red',
      'transparent',
      'rgba(255, 0, 0, 0.2)',
      'hsl(120 100% 50%)',
      'color(srgb 1 0 0 / 0.5)',
    ].map(color);
    const thrown = ['nope', 'var(--x)', '', undefined].map((bad) => {
      try {
        return color(bad as string);
      } catch (error) {
        return error instanceof TypeError && error.message;
      }
    });
    const many = (count: number) => {
      reads = 0;
      for (let i = 0; i < count; i++) color(`rgb(${i % 256}, ${i >> 8}, 7)`);
      return reads;
    };
    // An own color for each of 5,000 bars, in two frames.
    const frames = [many(5000), many(5000)];
    // More than it remembers.
    many(21_000);
    reads = 0;
    return { colors, thrown, frames, again: [color('#12ab34'), color('#12ab34'), color('rgb(7, 82, 7)')], reads };
  });
  expect(colors).toEqual([0xff34ab12, 0xff0000ff, 0, 0x330000ff, 0xff00ff00, 0x800000ff]);
  expect(thrown).toEqual([
    'Invalid color: nope',
    'Invalid color: var(--x)',
    'Invalid color: ',
    'Invalid color: undefined',
  ]);
  expect(frames).toEqual([5000, 0]);
  expect(again).toEqual([0xff34ab12, 0xff34ab12, 0xff075207]);
  expect(reads).toBe(1); // forgotten once, and then remembered like the last one
});

test('translucent colors of a theme are mixed with its background, so candles stay opaque', async ({ page }) => {
  await open(page);
  const { background, grid, up, down } = await page.evaluate(() => {
    const { resolveTheme, colors } = window.harness;
    return resolveTheme({
      ...colors,
      background: 'rgb(200 100 0 / 0.5)',
      grid: '#fff0',
      up: '#ffffff33',
      down: '#12ab34',
    });
  });
  expect(background).toBe(0xff003264);
  expect(grid).toBe(background);
  expect(up).toBe(0xff335b83);
  expect(down).toBe(0xff34ab12);
});

test('whatever one chart draws, the next one is right', async ({ page }) => {
  await exposeContext(page);
  await open(page);
  const result = await page.evaluate(() => {
    const { createWebGlRenderer, pane } = window.harness;
    const renderer = createWebGlRenderer();
    const good = () => {
      const { painter, show } = pane(80, 60, { height: 40 });
      painter.rect(0, 0, 40, 60, '#f00');
      painter.line([0, 20, 80, 20], 4, '#0f0');
      const at = show(renderer);
      return [at(10, 10), at(10, 20), at(70, 20), at(70, 10), at(10, 50)];
    };
    const before = good();

    const { painter, show, list } = pane(200, 100, { height: 50 });
    const values = [NaN, Infinity, -Infinity, 1e300, -1e300, 1e39, -1e39, 1e12, -1e12, 0, 25, 1e-300];
    for (const a of values) {
      for (const b of values) {
        painter.rect(a, b, b, a, 'rgba(255, 0, 0, 0.1)');
        painter.rect(a, 5, 10, b, 'blue');
        painter.line([a, b, b, a, 25, a, b, 25], 3, 'rgba(0, 255, 0, 0.1)');
        painter.line([10, 10, 20, 20], a, 'blue');
      }
    }
    for (let i = 0; i < 1000; i++) {
      painter.rect(i / 5, 0, 1, 50, `rgb(${i % 256}, ${i >> 8}, 0)`);
      painter.line([i / 5, 0, i / 5, 50], 1, `rgba(${i % 256}, ${i >> 8}, 0, 0.5)`);
    }
    const at = show(renderer);
    let outside = 0;
    for (let y = 50; y < 100; y++)
      for (let x = 0; x < 200; x++) if (at(x, y)[0] || at(x, y)[1] || at(x, y)[2]) outside++;
    const uploaded = [list.buffers.rect, list.buffers.line].map(({ words, stride, count }) => {
      const floats = new Float32Array(words.buffer);
      let absurd = 0;
      for (let i = 0; i < count * stride; i++) if (i % stride !== 4 && !(Math.abs(floats[i]!) < 1e5)) absurd++;
      return absurd;
    });
    const error = (window as unknown as Shared).sharedContext.getError();
    return { before, after: good(), outside, uploaded, error };
  });
  expect(result.before).toEqual([[255, 0, 0, 255], [0, 255, 0, 255], [0, 255, 0, 255], black, black]);
  expect(result).toEqual({ before: result.before, after: result.before, outside: 0, uploaded: [0, 0], error: 0 });
});

test('a line shader that does not link is an error for lines, and candles go on', async ({ page }) => {
  await breakShader(page, 'in vec4 ends');
  await open(page);
  const result = await page.evaluate(() => {
    const { createWebGlRenderer, pane } = window.harness;
    const renderer = createWebGlRenderer();
    const { painter, show, canvas } = pane(20, 20);
    painter.rect(0, 0, 20, 20, '#f00');
    const alone = show(renderer)(10, 10);
    painter.line([0, 10, 20, 10], 2, '#0f0');
    canvas.width = 20; // empties it
    let message = '';
    try {
      show(renderer);
    } catch (error) {
      message = (error as Error).message;
    }
    return { alone, message, painted: window.harness.painted(canvas) };
  });
  expect(result).toEqual({
    alone: [255, 0, 0, 255],
    message: 'the graphics driver rejected the shader',
    painted: 0,
  });
});
