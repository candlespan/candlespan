// What a module shows while a symbol loads, after a reload, and after the format of the page has failed.
import { expect, test } from '@playwright/test';
import type { ChartModule } from '../../src/module-types.ts';
import type { Bar, ChartState } from '../../src/types.ts';
import { expectCandles, mount, nextFrame, noWebGl, open } from './chart-setup.ts';
import { errors, rows } from './modules-setup.ts';

for (const own of [false, true]) {
  test(`a price is never rounded before the symbol is there${own ? ', in the format of the page' : ''}`, async ({
    page,
  }) => {
    await open(page);
    const seen = await page.evaluate(async (own) => {
      const { harness } = window;
      const texts: Record<string, string> = {};
      const show = async (
        when: string,
        options: Parameters<typeof harness.mount>[0],
        act = (_: ReturnType<typeof harness.mount>) => {},
      ) => {
        const element = document.createElement('div');
        /** An order ticket above the chart, as a broker writes it. */
        const ticket: ChartModule = {
          name: 'ticket',
          attach({ main, addPane, watch, addElement }) {
            const pane = addPane();
            watch(
              () => (element.textContent = [1.0847, 0.00002145].map(main.format).join(' ') + ` ${pane.format(1.0847)}`),
            );
            addElement('top', element);
          },
        };
        const priceAxis = own ? { format: (price: number) => `€${price}` } : undefined;
        const chart = harness.mount({ info: { tickSize: 1e-8 }, ...options, chart: { modules: [ticket], priceAxis } });
        await new Promise((resolve) => setTimeout(resolve, 100));
        act(chart);
        await new Promise((resolve) => setTimeout(resolve, 100));
        texts[`${when}, ${chart.chart.state.status}`] = element.textContent!;
        chart.chart.destroy();
      };
      await show('symbol', {});
      await show('history', { pages: ['pending'] });
      await show('unknown symbol', { unknownSymbol: true });
      await show('next symbol', {}, ({ feed, chart }) => {
        feed.resolveSymbol = () => new Promise(() => {});
        chart.update({ symbol: 'MSFT' });
      });
      return texts;
    }, own);
    const exact = own ? '€1.0847 €0.00002145' : '1.0847 0.00002145';
    const known = own ? exact : '1.08470000 0.00002145';
    expect(seen).toEqual({
      'symbol, ready': `${known} 1.0847000000`,
      // The price stands before the info of its symbol is there.
      'history, loading': `${exact} 1.0847`,
      'unknown symbol, failed': `${exact} 1.0847`,
      'next symbol, loading': `${exact} 1.0847`,
    });
  });
}

test('a price is not rounded either in a chart that cannot draw', async ({ page }) => {
  await noWebGl(page);
  await open(page);
  const texts = await page.evaluate(() => {
    const module = window.harness.study();
    window.harness.mount({ chart: { modules: [module] } });
    const { main, addPane } = module.seen.chart!;
    return [main.format(1.0847), addPane().format(1.0847)];
  });
  expect(texts).toEqual(['1.0847', '1.0847']);
});

for (const bars of [120, 1000]) {
  test(`a layer shows the state that a reload ends in, also without a new price, ${bars} bars`, async ({ page }) => {
    await mount(page, { bars, width: 500, height: 300 });
    await expectCandles(page);
    await page.evaluate(() => {
      let state: ChartState;
      let loaded: readonly Bar[] = [];
      const quote: ChartModule = {
        name: 'quote',
        attach({ main, watch }) {
          watch((next) => (state = next));
          main.addLayer({
            update: ({ bars }) => void (loaded = bars),
            draw() {},
            legend: window.harness.legendRows((index) => {
              const text = state.live
                ? loaded[index]!.close.toFixed(-Math.log10(state.info!.tickSize))
                : 'no live price';
              return { label: 'quote ', values: [{ text, color: '#fff' }] };
            }),
          });
        },
      };
      window.chart.chart.update({ modules: [quote] });
    });
    /** What the row says once the chart is quiet. */
    const row = async (live: boolean) => {
      await expect.poll(() => page.evaluate(() => window.chart.chart.state)).toMatchObject({ status: 'ready', live });
      await nextFrame(page);
      return (await rows(page))[0];
    };
    const close = await page.evaluate(
      (bars) => window.harness.generateBars(bars, { step: 86_400_000 }).at(-1)!.close,
      bars,
    );
    expect(await row(true)).toBe(`quote ${close.toFixed(2)}`);
    const disconnect = () => page.evaluate(() => window.chart.feed.disconnect());
    await disconnect();
    expect(await row(false)).toBe('quote no live price');
    await page.evaluate((bars) => {
      window.chart.feed.pages = [window.harness.generateBars(bars, { step: 86_400_000 })];
      window.chart.chart.reload();
    }, bars);
    expect(await row(true)).toBe(`quote ${close.toFixed(2)}`);
    await disconnect();
    expect(await row(false)).toBe('quote no live price');
    await page.evaluate((bars) => {
      const feed = new window.harness.FakeDatafeed();
      feed.pages = [window.harness.generateBars(bars, { step: 86_400_000 })];
      feed.info = { ...feed.info, tickSize: 0.0001 };
      window.chart.chart.update({ datafeed: feed });
    }, bars);
    expect(await row(true)).toBe(`quote ${close.toFixed(4)}`);
  });
}

for (const isAsync of [false, true]) {
  test(`${isAsync ? 'an async' : 'an ordinary'} update that got no price because the page did not know the currency yet leaves none of the old symbol`, async ({
    page,
  }) => {
    await open(page);
    await page.evaluate((isAsync) => {
      const { legendRows, mount, study } = window.harness;
      const module = study('last', {
        attach({ main }) {
          let label = '';
          const write = (bars: readonly Bar[]) => void (label = main.format(bars.at(-1)!.close));
          main.addLayer({
            update: isAsync ? async ({ bars }) => write(bars) : ({ bars }) => write(bars),
            draw() {},
            legend: legendRows(() => ({ label: `last ${label}`, values: [] })),
          });
        },
      });
      const format = (price: number) => {
        const { currency } = document.body.dataset;
        if (!currency) throw new Error('no currency yet');
        return `${currency}${price.toFixed(2)}`;
      };
      document.body.dataset.currency = '$';
      window.chart = mount({ chart: { priceAxis: { format }, modules: [module] } });
    }, isAsync);
    await expectCandles(page);
    expect((await rows(page))[0]).toMatch(/^last \$/);
    // So many bars that no older page is asked for, and no tick: nothing else tells the module of these bars.
    const close = await page.evaluate(() => {
      const { chart, feed } = window.chart;
      const bars = window.harness.generateBars(400, { step: 86_400_000 });
      feed.info = { ...feed.info, id: 'MSFT', name: 'MSFT' };
      feed.pages = [bars];
      document.body.dataset.currency = '';
      chart.update({ symbol: 'MSFT' });
      return bars.at(-1)!.close;
    });
    await expect(page.locator('[data-part=message] div')).toHaveText('Cannot draw the chart: no currency yet');
    await page.evaluate(() => void (document.body.dataset.currency = '€'));
    await page.mouse.move(300, 200);
    await expect(page.locator('[data-part=legend]')).toContainText('MSFT');
    // An async one is heard of after the frame.
    await page.mouse.move(310, 200);
    await expect.poll(async () => (await rows(page))[0]).toBe(`last €${close.toFixed(2)}`);
    expect(await errors(page)).toEqual(['render-failed Cannot draw the chart: no currency yet']);
  });
}

for (const redraws of [false, true]) {
  test(`an async update${redraws ? ' with a redraw() in it' : ''} that asks for a price the page cannot write is called again for another format, not for every frame`, async ({
    page,
  }) => {
    await open(page);
    await page.evaluate((redraws) => {
      const { mount, study } = window.harness;
      let calls = 0;
      let change = 'no text';
      const update = async () => {
        calls++;
        if (redraws) module.seen.chart!.redraw();
        change = module.seen.chart!.main.format(-1);
      };
      const legend = () => ({ label: `${calls} calls, ${change}`, values: [] });
      const module = study('change', { layer: { update, range: () => null, draw() {}, legend } });
      const format = (price: number) => {
        if (price < 0) throw new Error('no price below zero');
        return price.toFixed(2);
      };
      window.chart = mount({ chart: { priceAxis: { format }, modules: [module] } });
    }, redraws);
    await expectCandles(page);
    await nextFrame(page);
    const before = await errors(page);
    expect(before).toContain('render-failed Cannot draw the chart: no price below zero');
    const [row] = await rows(page);
    expect(row).toMatch(/^\d calls, no text$/);
    for (const press of [() => {}, () => page.mouse.down()]) {
      await press();
      for (let x = 100; x < 500; x += 40) {
        await page.mouse.move(x, 200);
        await nextFrame(page);
      }
    }
    expect(await errors(page)).toEqual(before);
    expect(await rows(page)).toEqual([row]);
    await page.evaluate(() => window.chart.chart.update({ priceAxis: { format: (price) => price.toFixed(1) } }));
    await nextFrame(page);
    expect(await rows(page)).toEqual([`${parseInt(row!) + 1} calls, -1.0`]);
  });
}

test('an async update leaves nothing of the old symbol when onError itself sets a format that can write the price', async ({
  page,
}) => {
  await open(page);
  await page.evaluate(() => {
    const { mount, study } = window.harness;
    let label = '';
    const module = study('change', {
      layer: {
        async update({ symbol: { name } }) {
          label = `${name} ${module.seen.chart!.main.format(name === 'AAPL' ? 1 : -1)}`;
        },
        range: () => null,
        draw() {},
        legend: () => ({ label, values: [] }),
      },
    });
    const format = (price: number) => {
      if (price < 0) throw new Error('no price below zero');
      return `$${price}`;
    };
    const onError = () => window.chart.chart.update({ priceAxis: undefined });
    window.chart = mount({ chart: { priceAxis: { format }, modules: [module], onError } });
  });
  await expectCandles(page);
  await expect.poll(() => rows(page)).toEqual(['AAPL $1']);
  await page.evaluate(() => {
    const { chart, feed } = window.chart;
    feed.info = { ...feed.info, id: 'MSFT', name: 'MSFT' };
    // So many bars that no older page is asked for: nothing else tells the module of these bars.
    feed.pages = [window.harness.generateBars(400, { step: 86_400_000 })];
    chart.update({ symbol: 'MSFT' });
  });
  await expect.poll(() => rows(page)).toEqual(['MSFT -1.00']);
});
