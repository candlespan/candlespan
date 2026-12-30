// The same shapes without WebGL: what a chart shows where the browser has none, or has lost it.
import { expect, test } from '@playwright/test';
import { open } from './chart-setup.ts';

for (const dpr of [1, 1.5, 2]) {
  test(`the same picture as with WebGL everywhere but at the edges, at a density of ${dpr}`, async ({ page }) => {
    await open(page);
    const seen = await page.evaluate((dpr) => {
      const { createWebGlRenderer, onCanvas, pane } = window.harness;
      const STEP = 13;
      const [width, height] = [300 * dpr, 200 * dpr];
      const read = (renderer: typeof onCanvas) => {
        // Not at the top left, so that a clip which is wrong can be seen.
        const { painter, show } = pane(width, height, { top: 20, width: 280, height: 160, dpr });
        const wave = (middle: number, size: number) =>
          Array.from({ length: 61 }, (_, i) => [i * 5, middle + size * Math.sin(i / 5)]).flat();
        painter.rect(-10, -10, 60, 60, '#f80');
        painter.rect(20, 20, 60, 60, 'rgba(0, 128, 255, 0.5)');
        painter.rect(40, 40, 60, 60, 'rgba(0, 128, 255, 0.5)');
        // Edges that cross, a fade up and one down, and one that is over before the area begins.
        painter.fill(wave(60, 40), wave(60, -40), 'lime', 0.4);
        painter.fill(wave(100, 20), wave(200, 0), 'red', 0.8, { full: 90, none: 160 });
        painter.fill(wave(20, 5), wave(60, 0), 'blue', 1, { full: 60, none: 20 });
        painter.fill(wave(140, 0), wave(150, 0), 'white', 1, { full: 20, none: 30 });
        // Over itself, with a gap, out of the pane, and a dot.
        painter.line([10, 150, 150, 10, 150, 150, 10, 10], 12, 'white', 0.5);
        painter.line([160, 80, 200, 80, NaN, NaN, 220, 80, 400, 300], 9, 'yellow');
        painter.line([250, 30, 250, 30], 16, 'cyan');
        painter.line(wave(110, 30), 6, '#f0f');
        return show(renderer);
      };
      const [expected, found] = [read(createWebGlRenderer()), read(onCanvas)];
      const near = [-2, -1, 0, 1, 2].flatMap((x) => [-2, -1, 0, 1, 2].map((y) => [x, y] as const));
      const wrong: string[] = [];
      let compared = 0;
      for (let y = 2; y < height - 2; y++) {
        for (let x = 2; x < width - 2; x++) {
          const pixel = expected(x, y);
          const isOff = (other: number[], by: number) => other.some((value, i) => Math.abs(value - pixel[i]!) > by);
          // A fade changes by less from row to row. An edge that changes less can only be off by less.
          if (near.some(([dx, dy]) => isOff(expected(x + dx, y + dy), STEP))) continue;
          compared++;
          if (isOff(found(x, y), STEP)) wrong.push(`${x}, ${y}: ${found(x, y)} and not ${pixel}`);
        }
      }
      return { wrong: wrong.slice(0, 10), share: compared / (width * height) };
    }, dpr);
    expect(seen.wrong).toEqual([]);
    expect(seen.share).toBeGreaterThan(0.5);
  });
}

test('no seam between the pieces of an area, a point every 0.37 px', async ({ page }) => {
  await open(page);
  const values = await page.evaluate(() => {
    const { onCanvas, pane } = window.harness;
    const { painter, show } = pane(200, 100);
    const line = (y: number) => Array.from({ length: 542 }, (_, i) => [i * 0.37, y]).flat();
    painter.fill(line(20), line(80), 'white', 0.5);
    const at = show(onCanvas);
    return [...new Set(Array.from({ length: 200 * 60 }, (_, i) => at(i % 200, 20 + Math.floor(i / 200))[0]!))];
  });
  expect(values).toHaveLength(1);
  expect([127, 128]).toContain(values[0]);
});

test('whatever a module passes, nothing throws or leaves the pane, and the next chart is right', async ({ page }) => {
  await open(page);
  const result = await page.evaluate(() => {
    const { onCanvas, pane } = window.harness;
    const good = () => {
      const { painter, show, canvas } = pane(80, 60, { height: 40 });
      painter.rect(0, 0, 40, 60, '#f00');
      painter.fill([0, 10, 80, 30], [0, 60, 80, 60], '#0f0', 0.5, { full: 10, none: 50 });
      painter.line([0, 10, 80, 30], 4, '#0f0');
      show(onCanvas);
      return canvas.toDataURL();
    };
    const before = good();
    const { painter, show } = pane(200, 100, { height: 50 });
    const values = [NaN, Infinity, -Infinity, 1e300, -1e300, 1e39, -1e39, 1e12, -1e12, 0, 25, 1e-300];
    for (const a of values) {
      for (const b of values) {
        painter.rect(a, b, b, a, 'rgba(255, 0, 0, 0.1)');
        painter.line([a, b, b, a, 25, a, b, 25], 3, 'rgba(0, 255, 0, 0.1)');
        painter.line([10, 10, 20, 20], a, 'blue');
        painter.fill([a, b, b, a, 25, a, b, 25], [a, 5, b, b, 25, b, b, a], 'rgba(0, 255, 0, 0.1)');
        painter.fill([0, 0, 200, 0], [0, 50, 200, 50], 'rgba(0, 255, 0, 0.1)', 0.1, { full: a, none: b });
      }
    }
    const at = show(onCanvas);
    let outside = 0;
    for (let y = 50; y < 100; y++) for (let x = 0; x < 200; x++) if (at(x, y).join() !== '0,0,0,255') outside++;
    return { outside, same: good() === before };
  });
  expect(result).toEqual({ outside: 0, same: true });
});
