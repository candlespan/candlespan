// picture() on a chart: the PNG is what stands on the page, without the buttons.
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import type { AnyModule } from '../../src/module-types.ts';
import type { PictureApi, PictureOptions } from '../../src/picture.ts';
import { nextFrame, open } from './chart-setup.ts';
import { errors } from './modules-setup.ts';

interface Setup {
  width?: number;
  theme?: 'dark' | 'light';
  options?: Omit<PictureOptions, 'place'>;
  polish?: boolean;
}

declare global {
  interface Window {
    picture: PictureApi;
    copied: Blob[];
  }
}

async function mountPicture(
  page: Page,
  { width = 800, theme = 'dark', options, polish = false }: Setup = {},
): Promise<void> {
  await open(page);
  await page.evaluate(
    ({ width, theme, options, polish }) => {
      const { harness } = window;
      const { rsi, sma } = harness;
      const modules = [
        ...(polish ? [harness.language(harness.pl)] : []),
        harness.volume(),
        harness.indicators({ available: [sma, rsi], initial: [{ id: 'sma' }, { id: 'rsi' }] }),
        harness.picture(options),
        harness.contextMenu(),
      ] as unknown as AnyModule[];
      window.chart = harness.mount({ width, height: 420, theme, chart: { modules } });
      window.picture = (window.chart.chart.modules as unknown as { picture: PictureApi }).picture;
    },
    { width, theme, options, polish },
  );
  await expect(page.locator('[data-part=legend-row]').filter({ hasText: /SMA 20\s*\d/ })).toBeVisible();
  await nextFrame(page);
}

// WebKit has 2 by itself, and the pixels are counted here.
test.use({ deviceScaleFactor: 1 });

const chart = (page: Page) => page.locator('[aria-roledescription=chart], [aria-roledescription=wykres]');

/** How many pixels of the picture are clearly another color than on the screen, of `total`. A row below the chart does not count. */
async function difference(
  page: Page,
  screen: Buffer,
  scale: number,
): Promise<{ off: number; total: number; size: number[] }> {
  return page.evaluate(
    async ([url, scale]) => {
      const pixels = async (source: Blob) => {
        const image = await createImageBitmap(source);
        const context = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
        context.drawImage(image, 0, 0);
        return context.getImageData(0, 0, image.width, image.height);
      };
      const [seen, taken] = await Promise.all([
        pixels(await (await fetch(url as string)).blob()),
        pixels(await window.picture.take()),
      ]);
      let off = 0;
      // By the brightness of blocks: the edge of a letter is never the same in a canvas and on a page.
      const block = 4 * (scale as number);
      const light = ({ data, width }: ImageData, left: number, top: number) => {
        let sum = 0;
        for (let y = top; y < top + block; y++) {
          for (let x = left; x < left + block; x++) {
            for (let i = 0; i < 3; i++) {
              sum += data[(y * width + x) * 4 + i]!;
            }
          }
        }
        return sum / (3 * block * block);
      };
      let total = 0;
      for (let top = 0; top + block <= seen.height; top += block) {
        for (let left = 0; left + block <= seen.width; left += block) {
          total++;
          if (Math.abs(light(seen, left, top) - light(taken, left, top)) > 40) {
            off++;
          }
        }
      }
      return { off, total, size: [taken.width, taken.height] };
    },
    [`data:image/png;base64,${screen.toString('base64')}`, scale] as const,
  );
}

for (const scale of [1, 2]) {
  test.describe(`at ${scale} device pixels`, () => {
    test.use({ deviceScaleFactor: scale });
    for (const [theme, width] of [
      ['dark', 800],
      ['light', 800],
      ['dark', 390],
    ] as const) {
      test(`the picture is what is on the screen: ${theme}, ${width} px`, async ({ page }) => {
        await mountPicture(page, { theme, width });
        const box = (await chart(page).boundingBox())!;
        const { off, total, size } = await difference(page, await chart(page).screenshot(), scale);
        expect(size).toEqual([Math.round(box.width * scale), Math.round(box.height * scale)]);
        expect(off / total).toBeLessThan(0.005);
        expect(await errors(page)).toEqual([]);
      });
    }
  });
}

test('the texts are in it, and a button under the mouse is not', async ({ page }) => {
  await mountPicture(page);
  const inked = () =>
    page.evaluate(async () => {
      const image = await createImageBitmap(await window.picture.take());
      const context = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
      context.drawImage(image, 0, 0);
      const root = document.querySelector('[aria-roledescription=chart]')!.getBoundingClientRect();
      const count = ({ left, top, width, height }: DOMRect) => {
        const { data } = context.getImageData(left - root.left, top - root.top, width, height);
        let found = 0;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i]! + data[i + 1]! + data[i + 2]! > 330) {
            found++;
          }
        }
        return found;
      };
      const row = document.querySelector('[data-part=legend-row]')!;
      return [row.querySelector('span')!, ...row.querySelectorAll('button')].map((part) =>
        count(part.getBoundingClientRect()),
      );
    });
  const at = (await page.locator('[data-part=legend-row]').first().boundingBox())!;
  await page.mouse.move(at.x + 5, at.y + 5);
  await expect(page.locator('[data-part=legend-row]').first().getByRole('button').first()).toBeVisible();
  const [name, ...buttons] = await inked();
  expect(name).toBeGreaterThan(20);
  expect(buttons.length).toBeGreaterThan(0);
  expect(Math.max(...buttons)).toBeLessThan(5);
});

test('what the page has just changed is in it', async ({ page }) => {
  await mountPicture(page);
  const corner = await page.evaluate(async () => {
    const { chart, harness } = window;
    chart.setLook({ theme: harness.light });
    const image = await createImageBitmap(await window.picture.take());
    const context = new OffscreenCanvas(1, 1).getContext('2d')!;
    context.drawImage(image, 0, 0);
    return [...context.getImageData(0, 0, 1, 1).data];
  });
  expect(Math.min(...corner)).toBeGreaterThan(230);
});

test('the caption is a line below, with a logo that the page may read', async ({ page }) => {
  const logo = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><path fill="#f0f" d="M0 0h40v20H0z"/></svg>')}`;
  await mountPicture(page, { options: { caption: { text: 'broker.example', logo } } });
  const { height: seen } = (await chart(page).boundingBox())!;
  const [height, pink] = await page.evaluate(async (seen) => {
    const image = await createImageBitmap(await window.picture.take());
    const context = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, seen, image.width, image.height - seen);
    let pink = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i]! > 250 && data[i + 1]! < 5 && data[i + 2]! > 250) {
        pink++;
      }
    }
    return [image.height, pink];
  }, seen);
  expect(height).toBe(seen + 36);
  expect(pink).toBeGreaterThan(700);
  // And without it again.
  expect(
    await page.evaluate(async () => {
      window.picture.update({ caption: undefined });
      return (await createImageBitmap(await window.picture.take())).height;
    }),
  ).toBe(seen);
});

test('another symbol while the logo loads: the picture and its name are of the moment of the press', async ({
  page,
}) => {
  let send = () => {};
  const asked = new Promise<void>((resolve) => {
    void page.route('https://logos.example/**', (route) => {
      send = () =>
        void route.fulfill({
          headers: { 'access-control-allow-origin': '*' },
          contentType: 'image/svg+xml',
          body: '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>',
        });
      resolve();
    });
  });
  await mountPicture(page);
  // Without the line of the caption, which only the second picture has.
  const { height } = (await chart(page).boundingBox())!;
  const pixels = (picture?: string) =>
    page.evaluate(
      async ([height, picture]) => {
        const blob = picture ? await (await fetch(picture)).blob() : await window.picture.take();
        const image = await createImageBitmap(blob);
        const context = new OffscreenCanvas(image.width, height).getContext('2d')!;
        context.drawImage(image, 0, 0);
        const { data } = context.getImageData(0, 0, image.width, height);
        return [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].join();
      },
      [height, picture] as const,
    );
  const before = await pixels();
  await page.evaluate(() => window.picture.update({ caption: { logo: 'https://logos.example/broker.svg' } }));
  const waiting = page.waitForEvent('download');
  await page.evaluate(() => void window.picture.save());
  await asked;
  await nextFrame(page);
  await nextFrame(page);
  await page.evaluate(() => {
    const { chart, feed } = window.chart;
    feed.info = { ...feed.info, id: 'ZETA', name: 'ZETA' };
    chart.update({ symbol: 'ZETA' });
  });
  await expect(page.locator('[data-part=legend]')).toContainText('ZETA');
  send();
  const download = await waiting;
  expect(download.suggestedFilename()).toMatch(/^AAPL-1D-/);
  const file = await readFile(await download.path());
  expect(await pixels(`data:image/png;base64,${file.toString('base64')}`)).toBe(before);
});

test('a logo that its server lets nobody read is told to the page, and a trader gets the picture without it', async ({
  page,
}) => {
  await page.route('https://logos.example/**', (route) =>
    route.fulfill({
      headers: { 'access-control-allow-origin': 'https://another.example' },
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>',
    }),
  );
  await mountPicture(page, { options: { caption: { logo: 'https://logos.example/broker.svg' } } });
  const said = await page.evaluate(() =>
    window.picture.take().then(
      () => '',
      (error: Error) => error.message,
    ),
  );
  expect(said).toBe(
    'picture: the logo https://logos.example/broker.svg could not be loaded. If it is from another site, its server has to send "Access-Control-Allow-Origin". If this page has a Content-Security-Policy, "img-src" has to allow the address',
  );
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Picture of the chart' }).click();
  await page.getByRole('menuitem', { name: 'Save picture' }).click();
  await download;
  expect(await errors(page)).toEqual([expect.stringContaining('Access-Control-Allow-Origin')]);
});

test('under a policy without img-src the logo is not loaded, and the error names it', async ({ page }) => {
  await page.goto('/test/browser/csp.html');
  const said = await page.evaluate(async () => {
    const path = '/src/picture/logo.ts';
    const { loadLogo } = (await import(path)) as { loadLogo(url: string): Promise<unknown> };
    const logo = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>';
    return loadLogo(logo).then(
      () => 'loaded',
      (error: Error) => error.message,
    );
  });
  expect(said).toContain('"img-src" has to allow the address');
  await expect(page.locator('body')).toHaveAttribute('data-violations', /img-src/);
});

test('a trader saves it with the button, and copies it with a right click', async ({ page }) => {
  await mountPicture(page);
  await page.evaluate(() => {
    window.copied = [];
    const write = async ([item]: ClipboardItem[]) => void window.copied.push(await item!.getType('image/png'));
    Object.defineProperty(navigator, 'clipboard', { value: { write }, configurable: true });
    window.picture.update({});
  });
  const waiting = page.waitForEvent('download');
  const button = page.getByRole('button', { name: 'Picture of the chart' });
  await button.click();
  await expect(page.getByRole('menuitem')).toHaveText(['Copy picture', 'Save picture']);
  await page.getByRole('menuitem', { name: 'Save picture' }).click();
  const download = await waiting;
  expect(download.suggestedFilename()).toMatch(/^AAPL-1D-\d{4}-\d\d-\d\d-\d{4}\.png$/);
  const file = await readFile(await download.path());
  expect(file.subarray(1, 4).toString()).toBe('PNG');
  await expect(page.locator('[aria-live]').filter({ hasText: 'Picture saved' })).toHaveCount(1);

  await chart(page).click({ button: 'right', position: { x: 300, y: 200 } });
  await page.getByRole('menuitem', { name: 'Copy picture' }).click();
  await expect
    .poll(() => page.evaluate(() => window.copied.map(({ type, size }) => [type, size > 5000])))
    .toEqual([['image/png', true]]);
  expect(await errors(page)).toEqual([]);
});

test('a browser that refuses to copy: the trader reads it, and the page hears of it', async ({ page }) => {
  await mountPicture(page, { polish: true });
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { write: () => Promise.reject(new Error('No permission')) },
      configurable: true,
    });
    window.picture.update({});
  });
  await page.getByRole('button', { name: 'Zdjęcie wykresu' }).click();
  await page.getByRole('menuitem', { name: 'Kopiuj zdjęcie' }).click();
  await expect(page.locator('[data-part=legend-row]', { hasText: 'Nie udało się skopiować zdjęcia' })).toBeVisible();
  expect(await errors(page)).toEqual([expect.stringContaining('No permission')]);
});

test('without our button the page takes it, and a chart without a size says so', async ({ page }) => {
  await mountPicture(page, { options: { controls: false } });
  await expect(page.getByRole('button', { name: 'Picture of the chart' })).toHaveCount(0);
  expect(await page.evaluate(async () => (await window.picture.take()).type)).toBe('image/png');
  const said = await page.evaluate(async () => {
    window.chart.box.style.display = 'none';
    // The chart hears of its size at the end of a frame.
    for (let i = 0; i < 2; i++) {
      await new Promise(requestAnimationFrame);
    }
    return window.picture.take().then(
      () => '',
      (error: Error) => error.message,
    );
  });
  expect(said).toContain('no size');
});
