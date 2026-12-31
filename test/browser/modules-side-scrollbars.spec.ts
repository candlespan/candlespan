// An element beside the chart where scrollbars take room, as on Windows. Playwright hides them in Chromium, and only a
// whole file can change that.
import { expect, test } from '@playwright/test';
import { nextFrame } from './chart-setup.ts';
import { mountStudies } from './modules-setup.ts';

test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } });

for (const [name, style] of [
  ['of 300 px', { width: '300px' }],
  ['as wide as its place, but at least 300 px', { width: '100%', minWidth: '300px' }],
] as const) {
  test(`an element ${name}: a scrollbar never covers it, and the chart keeps its width`, async ({
    page,
    browserName,
  }) => {
    test.fixme(browserName === 'webkit', 'its grid does not count the gutter, so the bar takes 15 px of the element');
    await mountStudies(page, undefined, { width: 900, height: 500 });
    // The system may let them lie over the page. Firefox can only do what the system says.
    await page.addStyleTag({ content: '::-webkit-scrollbar { width: 15px; height: 15px }' });
    await page.evaluate((style) => {
      const ticket = Object.assign(document.createElement('div'), { id: 'ticket' });
      Object.assign(ticket.style, style);
      window.studies[0]!.seen.chart!.addElement('side', ticket);
    }, style);
    const widths = async (width: number, height: number) => {
      await page.evaluate(
        ([width, height]) => {
          window.chart.box.style.width = `${width}px`;
          document.querySelector<HTMLElement>('#ticket')!.style.height = `${height}px`;
        },
        [width, height],
      );
      await nextFrame(page);
      return page.evaluate(() => {
        const [chart, side] = ['[role=group]', '[data-part=side]'].map((part) =>
          document.querySelector<HTMLElement>(part)!,
        );
        const { clientWidth, scrollWidth, offsetHeight, clientHeight } = side!;
        return {
          chart: chart!.offsetWidth,
          seen: clientWidth,
          all: scrollWidth,
          barAtTheBottom: offsetHeight - clientHeight,
        };
      });
    };
    const high = await widths(900, 700);
    expect(high).toEqual({ chart: high.chart, seen: 300, all: 300, barAtTheBottom: 0 });
    if (browserName !== 'firefox') {
      expect(high.chart).toBe(585);
    }
    expect(await widths(900, 100)).toEqual(high);
    // Below the chart it needs no room for a bar in advance.
    expect(await widths(390, 100)).toEqual({ chart: 390, seen: 390, all: 390, barAtTheBottom: 0 });
    await widths(390, 700);
    expect(await widths(900, 700)).toEqual(high);
  });
}
