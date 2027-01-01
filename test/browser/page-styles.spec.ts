// What a page gives to everything in it must not change what a price or an interval says.
import { expect, test, type Page } from '@playwright/test';
import { control, expectCandles, mount, nextFrame, open } from './chart-setup.ts';
import { mountControls, openForm, openMenu, openSearch } from './controls-setup.ts';

async function mountIn(page: Page, css: string): Promise<void> {
  await mount(page, { chart: { interval: '1m' }, step: 60_000, priceOffset: 60_000 });
  await expectCandles(page);
  await page.addStyleTag({ content: css });
  await nextFrame(page);
}

/** Every word of the legend that is seen, with a bar where it goes on in the next line. */
const words = (page: Page) =>
  page.evaluate(() => {
    const legend = window.chart.box.querySelector<HTMLElement>('[data-part=legend]')!;
    const range = document.createRange();
    const { bottom } = legend.getBoundingClientRect();
    const texts = [...legend.children].flatMap((part) => (part.firstChild ? [part.firstChild as Text] : []));
    const all = texts.flatMap((text) =>
      [...text.data.matchAll(/[^ ]+/g)].map(({ 0: word, index }) => ({ text, word, index })),
    );
    return all.map(({ text, word, index }) => {
      let seen = '';
      let line: number | undefined;
      for (let i = index; i < index + word.length; i++) {
        range.setStart(text, i);
        range.setEnd(text, i + 1);
        const { top } = range.getBoundingClientRect();
        if (top >= bottom - 1) {
          break;
        }
        if (line !== undefined && Math.abs(top - line) > 2) {
          seen += '|';
        }
        line = top;
        seen += text.data[i];
      }
      return seen;
    });
  });

for (const css of [
  'body { word-break: break-all }',
  'body { overflow-wrap: break-word }',
  'body { overflow-wrap: anywhere }',
  'body { line-break: anywhere }',
  '* { word-break: break-all; overflow-wrap: anywhere; line-break: anywhere }',
]) {
  test(`a page with ${css} leaves every price in one piece`, async ({ page }) => {
    await mountIn(page, css);
    const broken: string[] = [];
    for (const width of [400, 360, 340, 320, 300, 280, 200, 160, 140, 120, 100, 80]) {
      await page.evaluate((width) => void (window.chart.box.style.width = `${width}px`), width);
      await nextFrame(page);
      for (const word of await words(page)) {
        if (/\d\|?[\d.,]*\|/.test(word)) {
          broken.push(`${width}: ${word}`);
        }
      }
    }
    expect(broken).toEqual([]);
  });
}

for (const rule of ['body', 'div']) {
  test(`a page that writes its ${rule} in capital letters does not turn a minute into a month`, async ({ page }) => {
    await mountIn(page, `${rule} { text-transform: uppercase }`);
    expect(await page.locator('[data-part=legend]').innerText()).toContain('· 1m ');
  });
}

test('no text of a control gets such a style either', async ({ page }) => {
  await mountControls(page);
  const styles = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('[data-part=top-row], [data-part=top-row] *, [role=group], [role=group] *')].map(
        (part) => {
          const { textTransform, wordBreak, lineBreak, overflowWrap } = getComputedStyle(part);
          return [part.tagName, textTransform, wordBreak, lineBreak, overflowWrap].join();
        },
      ),
    );
  for (const show of [openMenu, openForm, openSearch]) {
    await show(page);
    const before = await styles();
    expect(before.length).toBeGreaterThan(20);
    const content =
      'body { text-transform: uppercase; word-break: break-all; line-break: anywhere; overflow-wrap: anywhere }';
    const tag = await page.addStyleTag({ content });
    expect(await styles()).toEqual(before);
    await tag.evaluate((each) => (each as HTMLElement).remove());
    await page.keyboard.press('Escape');
  }
});

for (const rowed of [false, true]) {
  test(`a page that gives its boxes a padding does not stretch the picture, ${rowed ? 'with' : 'without'} a row above`, async ({
    page,
  }) => {
    if (rowed) {
      await mountControls(page);
    } else {
      await mount(page);
    }
    await expect
      .poll(() => page.evaluate(() => window.harness.painted(window.chart.canvas('base'))))
      .toBeGreaterThan(0);
    const sizes = () =>
      page.evaluate(() => {
        const { box, canvas } = window.chart;
        const { width, right, bottom } = canvas('base').getBoundingClientRect();
        const outer = box.getBoundingClientRect();
        return {
          buffer: canvas('base').width / devicePixelRatio,
          width,
          right: outer.right - right,
          bottom: outer.bottom - bottom,
        };
      });
    const before = await sizes();
    expect(before).toMatchObject({ width: before.buffer, right: 0, bottom: 0 });
    await page.addStyleTag({ content: 'body > div > div { padding: 10px }' });
    await nextFrame(page);
    expect(await sizes()).toEqual(before);
  });
}

test('a page that gives every div a background leaves the candles in sight', async ({ page }) => {
  await mount(page);
  await expectCandles(page);
  const seen = async () => {
    const png = (await page.locator('[role=group]').screenshot()).toString('base64');
    return page.evaluate(async (png) => {
      const image = Object.assign(new Image(), { src: `data:image/png;base64,${png}` });
      await image.decode();
      const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
      canvas.getContext('2d')!.drawImage(image, 0, 0);
      return window.harness.count(canvas, '#00ff00');
    }, png);
  };
  const before = await seen();
  expect(before).toBeGreaterThan(0);
  await page.addStyleTag({ content: 'div { background: #fff }' });
  await nextFrame(page);
  expect(await seen()).toBe(before);
});

/** Where everything stands in a chart that is not live and has negative prices, and what is written on its axes. */
async function look(page: Page, css: string) {
  await open(page);
  if (css) {
    await page.addStyleTag({ content: css });
  }
  await page.evaluate(() => {
    const { mount, volume, indicators, macd } = window.harness;
    const modules = [volume(), indicators({ available: [macd], initial: [{ id: 'macd' }] })];
    window.chart = mount({ width: 520, priceOffset: -400, chart: { modules } });
  });
  await expectCandles(page);
  await page.evaluate(() => window.chart.feed.disconnect());
  await control(page, 'setCrosshair', { x: 100, y: 200 });
  return page.evaluate(async () => {
    const { box, canvas } = window.chart;
    const origin = box.getBoundingClientRect();
    const seen = [...box.querySelectorAll('*')].filter((part) => part.getClientRects().length);
    const places = seen.map((part) => {
      const { left, top, width, height } = part.getBoundingClientRect();
      const place = [left - origin.left, top - origin.top, width, height].map(Math.round);
      return `${part.tagName} ${part.children.length ? '' : part.textContent} ${place}`;
    });
    return { places, axes: await window.harness.pixelsOf(canvas('overlay')) };
  });
}

for (const css of [
  'body { direction: rtl }',
  '* { direction: rtl }',
  '* { line-height: 1.6 }',
  'div { line-height: 24px }',
]) {
  test(`a page with ${css} moves nothing, and no sign goes behind its price`, async ({ page }) => {
    const usual = await look(page, '');
    const styled = await look(page, css);
    expect(usual.places.length).toBeGreaterThan(20);
    expect(styled.places).toEqual(usual.places);
    expect(styled.axes).toBe(usual.axes);
  });
}

for (const css of ['* { line-height: calc(1em + 0.5rem) }', 'div { line-height: 24px }']) {
  test(`a page with ${css} cuts no price in half in a low chart`, async ({ page }) => {
    await mountIn(page, css);
    const seen = await page.evaluate(async () => {
      const { box } = window.chart;
      const legend = box.querySelector('[data-part=legend]')!;
      const range = document.createRange();
      const seen = { whole: 0, cut: [] as string[] };
      for (const width of [120, 200, 320]) {
        for (let height = 50; height <= 200; height += 10) {
          Object.assign(box.style, { width: `${width}px`, height: `${height}px` });
          for (let i = 0; i < 3; i++) {
            await new Promise(requestAnimationFrame);
          }
          const { bottom } = legend.getBoundingClientRect();
          const walker = document.createTreeWalker(legend, NodeFilter.SHOW_TEXT);
          const lines: DOMRect[] = [];
          while (walker.nextNode()) {
            range.selectNodeContents(walker.currentNode);
            lines.push(...range.getClientRects());
          }
          for (const line of lines) {
            // The digits, without what a font leaves free above and below them.
            if (!line.width || line.top + 3 >= bottom) {
              continue;
            }
            if (line.bottom - 3 <= bottom) {
              seen.whole++;
            } else {
              seen.cut.push(`${width} x ${height}`);
            }
          }
        }
      }
      return seen;
    });
    expect(seen.cut).toEqual([]);
    expect(seen.whole).toBeGreaterThan(20);
  });
}
