// Prices and times as the page writes them. Its functions are foreign code that runs while the chart is drawn.
import { expect, test, type Page } from '@playwright/test';
import { generateBars } from '../helpers/bars.ts';
import { colored, confirmLive, control, expectCandles, mount, nextFrame, open, recordTexts } from './chart-setup.ts';
import { layout, PLOT, ready, shown } from './input-setup.ts';
import { errors, rows } from './modules-setup.ts';

type Texts = { texts: { text: string; x: number }[] };

const legend = (page: Page) => page.locator('[data-part=legend]');
const message = (page: Page) => page.locator('[data-part=message] div');
const root = (page: Page) => page.locator('[role=group]');
const texts = (page: Page) => page.evaluate(() => (window as unknown as Texts).texts.splice(0));

test('priceAxis.format: axis, tag, legend and accessible name agree', async ({ page }) => {
  await recordTexts(page);
  await open(page);
  await page.evaluate(() => {
    const { mount, study } = window.harness;
    const priceAxis = { format: (price: number) => `${price.toFixed(1)} zł` };
    window.chart = mount({ chart: { priceAxis, modules: [study('main'), study('own', { own: true })] } });
  });
  await expectCandles(page);
  await texts(page);
  await control(page, 'setCrosshair', { x: 300, y: 150 });
  const drawn = (await texts(page)).map(({ text }) => text);
  const { panes } = await layout(page);
  const bars = await page.evaluate(() => window.harness.generateBars(120, { step: 86_400_000 }));
  const last = `${bars.at(-1)!.close.toFixed(1)} zł`;
  const ours = drawn.filter((text) => text.endsWith(' zł'));
  // All ticks but one or two next to the tag of the last price, that tag, and the one of the crosshair.
  expect(ours.length).toBeGreaterThanOrEqual(panes[0]!.ticks.length);
  expect(ours).toContain(last);
  // The pane of a module keeps its own numbers.
  expect(drawn.filter((text) => /^\d+(\.\d+)?$/.test(text)).length).toBeGreaterThan(1);
  await expect(legend(page)).toHaveText(/Open\s\d+\.\d\szł.*High\s\d+\.\d\szł.*Low\s\d+\.\d\szł.*Close\s\d+\.\d\szł/);
  expect(await rows(page)).toEqual([
    expect.stringMatching(/^main\s*\d+\.\d zł$/),
    expect.stringMatching(/^own\s*\d+\.\d+$/),
  ]);
  await control(page, 'setCrosshair', null);
  await expect(legend(page)).toContainText(`Close ${last}`);
  await expect(root(page)).toHaveAttribute('aria-label', `AAPL, 1D, ${last}`);

  // The held price of a focused chart too.
  await root(page).focus();
  await page.evaluate(() => window.chart.chart.update({ priceAxis: { format: (price) => `$${Math.round(price)}` } }));
  await nextFrame(page);
  const dollars = `$${Math.round(bars.at(-1)!.close)}`;
  await expect(root(page)).toHaveAttribute('aria-label', new RegExp(`^AAPL, 1D, \\${dollars} at `));
  await expect(legend(page)).toContainText(`Close ${dollars}`);
  expect(await errors(page)).toEqual([]);
});

test('priceAxis.format: one that throws is render-failed and recovers with the next update', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const { mount, study } = window.harness;
    window.studies = [study('main')];
    window.chart = mount({ chart: { modules: window.studies } });
  });
  await expectCandles(page);
  const usual = await legend(page).textContent();
  const name = await root(page).getAttribute('aria-label');
  await page.evaluate(() => {
    const format = () => {
      throw new Error('no such currency');
    };
    window.chart.chart.update({ priceAxis: { format } });
  });
  await nextFrame(page);
  await expect(message(page)).toHaveText('Cannot draw the chart: no such currency');
  // Reported once, and nobody else is to blame.
  expect(await errors(page)).toEqual(['render-failed Cannot draw the chart: no such currency']);
  expect(await colored(page, '#00ff00')).toBe(0);
  await expect(legend(page)).toHaveText('');
  await expect(root(page)).toHaveAttribute('aria-label', 'AAPL, 1D');
  // Neither a focus nor a new price brings it back or reports it again.
  await root(page).focus();
  await root(page).blur();
  await confirmLive(page);
  await nextFrame(page);
  expect(await errors(page)).toHaveLength(1);
  expect(await page.evaluate(() => window.studies[0]!.seen.cleaned)).toBe(0);

  await page.evaluate(() => window.chart.chart.update({ priceAxis: undefined }));
  await nextFrame(page);
  await expect(message(page)).toHaveText('');
  expect(await colored(page, '#00ff00')).toBeGreaterThan(0);
  await expect(legend(page)).toHaveText(usual!);
  await expect(root(page)).toHaveAttribute('aria-label', name!);
  expect(await rows(page)).toEqual([expect.stringMatching(/^main/)]);
});

test('a module that asks for a price in a format that throws is not to blame', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const { mount, study } = window.harness;
    const asks = (name: 'update' | 'range' | 'draw' | 'legend') => {
      const nothing = { update() {}, range: () => null, draw() {}, legend: () => null };
      const module = study(name, { layer: { ...nothing, [name]: () => (module.seen.chart!.main.format(1), null) } });
      return module;
    };
    window.studies = (['update', 'range', 'draw', 'legend'] as const).map(asks);
    window.chart = mount({ chart: { modules: window.studies } });
  });
  await expectCandles(page);
  expect(await errors(page)).toEqual([]);
  await page.evaluate(() => {
    const format = () => {
      throw new Error('boom');
    };
    window.chart.chart.update({ priceAxis: { format } });
  });
  await nextFrame(page);
  expect(await errors(page)).toEqual(['render-failed Cannot draw the chart: boom']);
  await page.evaluate(() => window.chart.chart.update({ priceAxis: undefined }));
  await nextFrame(page);
  expect(await errors(page)).toHaveLength(1);
  expect(await page.evaluate(() => window.studies.map(({ seen }) => seen.cleaned))).toEqual([0, 0, 0, 0]);
  expect(await colored(page, '#00ff00')).toBeGreaterThan(0);
});

test('a module that asks for a price outside of a frame gets the usual text while the format throws, and stays', async ({
  page,
}) => {
  await open(page);
  await page.evaluate(() => {
    const { mount, study } = window.harness;
    const asked: string[] = [];
    Object.assign(window, { asked });
    const module = study('main', {
      attach: (chart) => {
        asked.push(`attach ${chart.main.format(1)}`);
        chart.watch(() => asked.push(`watch ${chart.main.format(2)}`));
      },
    });
    const format = () => {
      throw new Error('no such currency');
    };
    window.studies = [module];
    window.chart = mount({ chart: { modules: window.studies, priceAxis: { format } } });
  });
  await expect.poll(() => errors(page)).toEqual(['render-failed Cannot draw the chart: no such currency']);
  await confirmLive(page);
  await nextFrame(page);
  const asked = await page.evaluate(() => (window as unknown as { asked: string[] }).asked);
  // Nobody knows the decimals of the symbol before it is loaded.
  expect(new Set(asked)).toEqual(new Set(['attach 1', 'watch 2', 'watch 2.00']));
  // Reported once, and the module is not the one that is taken out.
  expect(await errors(page)).toHaveLength(1);
  // Once more for another symbol, as without such a module.
  await page.evaluate(() => {
    window.chart.feed.pages = [window.harness.generateBars(120, { step: 86_400_000 })];
    window.chart.chart.update({ symbol: 'MSFT' });
  });
  await expect.poll(() => page.evaluate(() => window.chart.chart.state.status)).toBe('ready');
  await nextFrame(page);
  expect(await errors(page)).toHaveLength(2);
  await page.evaluate(() => window.chart.chart.update({ priceAxis: undefined }));
  await expectCandles(page);
  expect(await rows(page)).toEqual([expect.stringMatching(/^main/)]);
  expect(await page.evaluate(() => window.studies[0]!.seen.cleaned)).toBe(0);
});

test('a format that fails again after it worked, or for another symbol, is reported again, whether or not a module has asked before', async ({
  page,
}) => {
  await open(page);
  for (const asks of [false, true]) {
    await page.evaluate((asks) => {
      const { mount, study } = window.harness;
      const broken = { why: 'rates are not loaded yet' };
      Object.assign(window, { broken });
      const format = (price: number) => {
        if (broken.why) {
          throw new Error(broken.why);
        }
        return `${price}`;
      };
      window.chart?.box.remove();
      const module = study('main', {
        attach: (chart) => {
          if (!asks) {
            return;
          }
          chart.main.format(1);
          chart.watch(() => chart.main.format(2));
        },
      });
      window.chart = mount({ chart: { priceAxis: { format }, modules: [module] } });
      broken.why = '';
    }, asks);
    await expectCandles(page);
    const all = asks ? ['rates are not loaded yet'] : [];
    const expectReports = async () =>
      expect(await errors(page)).toEqual(all.map((why) => `render-failed Cannot draw the chart: ${why}`));
    const setReason = async (why: string) => {
      await page.evaluate((why) => Object.assign((window as unknown as { broken: object }).broken, { why }), why);
      await control(page, 'setCrosshair', { x: 300, y: 150 });
    };
    await expectReports();
    for (const why of ['no such currency', 'rates are not loaded yet', 'another reason']) {
      await setReason(why);
      await expect(message(page)).toHaveText(`Cannot draw the chart: ${why}`);
      all.push(why);
      await expectReports();
      // Still the same failure.
      await setReason(why);
      await expectReports();
      if (why === 'another reason') {
        break;
      }
      await setReason('');
      await expect(message(page)).toHaveText('');
    }
    await page.evaluate(() => {
      const { chart, feed } = window.chart;
      feed.info = { ...feed.info, id: 'MSFT', name: 'MSFT' };
      feed.pages = [window.harness.generateBars(120, { step: 86_400_000 })];
      chart.update({ symbol: 'MSFT' });
    });
    all.push('another reason');
    await expect.poll(async () => (await errors(page)).length).toBe(all.length);
    await expect(message(page)).toHaveText('Cannot draw the chart: another reason');
    await nextFrame(page);
    await expectReports();
  }
});

test('the page gets prices of the symbol: no digits of a computed value, and different labels at different heights', async ({
  page,
}) => {
  await recordTexts(page);
  await ready(page);
  const show = async (format: 'whole' | 'exact') => {
    await page.evaluate((format) => {
      const seen = new Set<number>();
      Object.assign(window, { seen });
      const write = (price: number) => (format === 'whole' ? `€${Math.round(price)}` : `€${price}`);
      window.chart.chart.update({ priceAxis: { format: (price) => (seen.add(price), write(price)) } });
    }, format);
    await control(page, 'setCrosshair', { x: 300, y: 151.3 });
    await texts(page);
    await control(page, 'setCrosshair', { x: 300, y: 152.7 });
    return (await texts(page)).map(({ text }) => text).filter((text) => text.startsWith('€'));
  };
  await show('exact');
  const prices = await page.evaluate(() => [...(window as unknown as { seen: Set<number> }).seen]);
  expect(prices.length).toBeGreaterThan(10);
  expect(prices.filter((price) => price !== Number(price.toFixed(2)))).toEqual([]);
  // Zoomed in until the usual ticks are less than 1 apart.
  await control(page, 'scalePrice', 0.1);
  // The last two are the tags of the last price and of the crosshair.
  const ticks = (await show('whole')).slice(0, -2);
  expect(ticks.length).toBeGreaterThan(0);
  expect(new Set(ticks).size).toBe(ticks.length);
});

test('the crosshair just below zero says 0.00, not -0.00, also in the format of the page', async ({ page }) => {
  await recordTexts(page);
  // The last price is 0.
  await ready(page, { priceOffset: -generateBars(120, { step: 86_400_000 }).at(-1)!.close });
  for (const own of [false, true]) {
    await page.evaluate((own) => {
      const { format } = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2 });
      window.chart.chart.update({ priceAxis: own ? { format: (price) => `€${format(price)}` } : undefined });
    }, own);
    await nextFrame(page);
    const { height, range } = (await layout(page)).panes[0]!;
    await texts(page);
    await control(page, 'setCrosshair', { x: 300, y: ((range!.max + 0.002) / (range!.max - range!.min)) * height });
    // The time of the crosshair is the last text, and its price the one before.
    expect((await texts(page)).at(-2)!.text).toBe(own ? '€0.00' : '0.00');
  }
});

test('a chart that is created, hidden or not, with a format that throws says so and goes on', async ({ page }) => {
  for (const hidden of [false, true]) {
    await open(page);
    await page.evaluate((hidden) => {
      const format = () => {
        throw new Error('boom');
      };
      window.chart = window.harness.mount({ hidden, chart: { priceAxis: { format } } });
    }, hidden);
    await expect.poll(() => errors(page)).toEqual(['render-failed Cannot draw the chart: boom']);
    await page.evaluate(() => {
      window.chart.box.style.display = '';
      window.chart.chart.update({ priceAxis: { format: (price) => `${price}!` } });
    });
    await expectCandles(page);
    await expect(legend(page)).toContainText('!');
    await expect(message(page)).toHaveText('');
  }
});

test('a format that starts to throw before the chart is focused is no error of the page', async ({ page }) => {
  const uncaught: string[] = [];
  page.on('pageerror', (error) => uncaught.push(error.message));
  await ready(page);
  await page.evaluate(() => {
    const broken = { now: false };
    Object.assign(window, { broken });
    const format = (price: number) => {
      if (broken.now) {
        throw new Error('boom');
      }
      return `${price}`;
    };
    window.chart.chart.update({ priceAxis: { format } });
  });
  await nextFrame(page);
  await page.evaluate(() => Object.assign((window as unknown as { broken: object }).broken, { now: true }));
  // Without a frame: the name for screen readers asks for the price.
  await root(page).focus();
  expect(await errors(page)).toEqual(['render-failed Cannot draw the chart: boom']);
  await expect(root(page)).toHaveAttribute('aria-label', 'AAPL, 1D');
  expect(uncaught).toEqual([]);
});

test('a format that changes the symbol in any of its calls leaves no old price', async ({ page }) => {
  // A chart for each call.
  test.slow();
  await open(page);
  const left = await page.evaluate(async () => {
    const { mount, count, painted } = window.harness;
    const frame = async () => {
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
    };
    /** Changes the symbol in this call, and returns how many calls there were and what the chart shows. */
    const run = async (wanted: number) => {
      const { chart, feed, box, canvas, errors } = mount();
      while (chart.state.status !== 'ready') {
        await frame();
      }
      feed.pages = [new Promise(() => {})];
      feed.info = { ...feed.info, name: 'MSFT' };
      let calls = 0;
      const format = (price: number) => {
        if (++calls === wanted) {
          chart.update({ symbol: 'MSFT' });
        }
        return `${price}`;
      };
      chart.update({ priceAxis: { format } });
      const look = async () => {
        await new Promise(requestAnimationFrame);
        const legend = box.querySelector('[data-part=legend]')!.textContent;
        const name = box.querySelector('[role=group]')!.getAttribute('aria-label');
        return [legend, name, count(canvas('base'), '#00ff00') + painted(canvas('overlay')), errors.length].join('|');
      };
      // Also in the frame in which it happened.
      const shown = [await look(), await look()];
      chart.destroy();
      box.remove();
      return { calls, shown };
    };
    const { calls } = await run(Infinity);
    const seen = new Set<string>();
    for (let i = 1; i <= calls; i++) {
      for (const shown of (await run(i)).shown) {
        seen.add(shown);
      }
    }
    return { calls, seen: [...seen] };
  });
  expect(left.calls).toBeGreaterThan(10);
  expect(left.seen).toEqual(['MSFT · 1D|MSFT, 1D|0|0']);
});

test('a long price of the page never loses digits and leaves the candles half of the chart', async ({ page }) => {
  await recordTexts(page);
  await ready(page);
  await page.evaluate(() => {
    window.chart.chart.update({ priceAxis: { format: (price) => `${price.toFixed(2)} ${'very '.repeat(20)}long` } });
  });
  await nextFrame(page);
  await texts(page);
  await control(page, 'setCrosshair', { x: 100, y: 100 });
  expect((await layout(page)).width).toBe(400);
  // The two tags cover some of the plot, and no tick is cut.
  const drawn = (await texts(page)).filter(({ text }) => text.endsWith('long'));
  expect(drawn).toHaveLength(2);
  for (const { x } of drawn) {
    expect(x).toBeLessThan(400);
  }
  expect((await shown(page)).crosshair).not.toBeNull();
});

test('timeAxis.format for ticks and for the crosshair', async ({ page }) => {
  await recordTexts(page);
  await ready(page);
  const show = async (length: number) => {
    await page.evaluate((length) => {
      const seen = new Set<string>();
      Object.assign(window, { seen });
      const format = (time: number, kind: 'tick' | 'crosshair') => {
        seen.add(`${kind} ${new Date(time).toISOString().slice(10)}`);
        return `${kind} ${new Date(time).toISOString().slice(0, 10)}`.padEnd(length, '.');
      };
      window.chart.chart.update({ timeAxis: { format } });
    }, length);
    await nextFrame(page);
    await texts(page);
    await control(page, 'setCrosshair', { x: 300, y: 150 + length });
    return texts(page);
  };
  const drawn = await show(0);
  const ticks = drawn.filter(({ text }) => text.startsWith('tick'));
  expect(ticks.length).toBeGreaterThan(3);
  const times = await page.evaluate(() =>
    window.harness.generateBars(120, { step: 86_400_000 }).map(({ time }) => time),
  );
  const { barWidth, rightOffset } = await shown(page);
  const index = Math.round(119 + rightOffset - (PLOT.width - 300) / barWidth);
  expect(drawn.at(-1)!.text).toBe(`crosshair ${new Date(times[index]!).toISOString().slice(0, 10)}`);
  // The times are those of the bars, not of a tick between them.
  expect(await page.evaluate(() => [...(window as unknown as { seen: Set<string> }).seen].sort())).toEqual([
    `crosshair T00:00:00.000Z`,
    `tick T00:00:00.000Z`,
  ]);

  // Labels that are wider than ours do not run into each other.
  const wide = (await show(40)).filter(({ text }) => text.startsWith('tick'));
  expect(wide.length).toBeGreaterThan(0);
  expect(wide.length).toBeLessThan(ticks.length);
  const width = await page.evaluate((text) => {
    const context = window.chart.canvas('overlay').getContext('2d')!;
    return context.measureText(text).width;
  }, wide[0]!.text);
  wide.slice(1).forEach(({ x }, i) => expect(x - wide[i]!.x).toBeGreaterThan(width));
});

for (const wrong of ['tick', 'crosshair'] as const) {
  test(`timeAxis.format: one that throws for the ${wrong} is render-failed and recovers`, async ({ page }) => {
    await ready(page);
    await page.evaluate((wrong) => {
      const format = (_: number, kind: 'tick' | 'crosshair') => {
        if (kind === wrong) {
          throw new Error('boom');
        }
        return kind;
      };
      window.chart.chart.update({ timeAxis: { format } });
    }, wrong);
    await nextFrame(page);
    const boom = ['render-failed Cannot draw the chart: boom'];
    // The legend has the time of a bar also without a crosshair.
    expect(await errors(page)).toEqual(boom);
    expect(await colored(page, '#00ff00')).toBe(0);
    await expect(legend(page)).toHaveText('');
    await page.evaluate(() => window.chart.chart.update({ timeAxis: false }));
    await nextFrame(page);
    expect(await colored(page, '#00ff00')).toBeGreaterThan(0);
    await expect(legend(page)).toContainText('Close ');
    await expect(message(page)).toHaveText('');
  });
}

test('a format that throws what cannot even be asked for its class is render-failed too', async ({ page }) => {
  await ready(page);
  for (const axis of ['priceAxis', 'timeAxis']) {
    await page.evaluate((axis) => {
      const { proxy, revoke } = Proxy.revocable({}, {});
      revoke();
      const format = () => {
        throw proxy;
      };
      window.chart.chart.update({ [axis]: { format } });
    }, axis);
    await nextFrame(page);
    expect(await errors(page)).toEqual(['render-failed Cannot draw the chart: unknown reason']);
    await expect(message(page)).toHaveText('Cannot draw the chart: unknown reason');
    expect(await colored(page, '#00ff00')).toBe(0);
    await page.evaluate((axis) => window.chart.chart.update({ [axis]: undefined }), axis);
    await expectCandles(page);
    await page.evaluate(() => void window.chart.errors.splice(0));
  }
});

test('the times of the page are shown in every zoom and with an own time zone', async ({ page }) => {
  await mount(page, { chart: { timezone: 'Asia/Tokyo' } });
  await expectCandles(page);
  const kinds = await page.evaluate(async () => {
    const seen = new Set<boolean>();
    const times = new Set(window.harness.generateBars(120, { step: 86_400_000 }).map(({ time }) => time));
    window.chart.chart.update({ timeAxis: { format: (time) => (seen.add(times.has(time)), 'x') } });
    for (const barWidth of [0.5, 3, 40, 100]) {
      window.chart.chart.update({ view: { barWidth } });
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
    }
    return [...seen];
  });
  expect(kinds).toEqual([true]);
  expect(await errors(page)).toEqual([]);
});
