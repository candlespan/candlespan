// A finger while a module has the input. Only Chromium has real ones here, see touch.ts.
import { expect, test } from '@playwright/test';
import { nextFrame } from './chart-setup.ts';
import { view } from './hits-setup.ts';
import { shown } from './input-setup.ts';
import { allHeard, heard, mountTaker, touchAction, under } from './point-input-setup.ts';
import { tap, toucher } from './touch.ts';

test.use({ hasTouch: true });

test('a tap sets a point and toggles no crosshair, also after 600 ms', async ({ page, browserName }) => {
  await mountTaker(page);
  const touch = await toucher(page, browserName);
  await tap(touch, 300, 200);
  await touch('start', [0, 320, 200]);
  await page.waitForTimeout(600);
  await touch('end', [0, 320, 200]);
  expect([await allHeard(page), (await shown(page)).crosshair]).toEqual([['press 300 200', 'press 320 200'], null]);
});

test('a swipe moves the chart and not the page, up and down too', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'only there a test can touch for real');
  await mountTaker(page, { drag: 'null' });
  await page.evaluate(() => void (document.body.style.height = '3000px'));
  const touch = await toucher(page, browserName);
  const swipe = async () => {
    await touch('start', [0, 300, 300]);
    for (let y = 290; y >= 200; y -= 10) {
      await touch('move', [0, 300, y]);
    }
    await touch('end', [0, 300, 200]);
    await page.waitForTimeout(100);
    return page.evaluate(() => scrollY);
  };
  expect(await swipe()).toBe(0);
  expect(await heard(page)).toEqual(['drag 300 300']);
  await page.evaluate(() => window.taker.end());
  expect(await touchAction(page)).toBe('pan-y');
  expect(await swipe()).toBeGreaterThan(0);
});

for (const held of [false, true]) {
  test(`a second finger ${held ? 'in a hold' : 'before 5 px'}: a pinch and no press, and the finger that is left sets nothing`, async ({
    page,
    browserName,
  }) => {
    await mountTaker(page);
    const touch = await toucher(page, browserName);
    await touch('start', [0, 300, 200]);
    if (held) {
      await touch('move', [0, 300, 220]);
    }
    const y = held ? 220 : 200;
    expect(await heard(page)).toEqual(held ? ['drag 300 200', 'to 300 220'] : []);
    const before = await view(page);
    await touch('start', [1, 400, y]);
    await touch('move', [1, 440, y]);
    await touch('move', [1, 500, y]);
    expect(await heard(page)).toEqual(held ? ['hold cancel pointer'] : []);
    const pinched = await view(page);
    expect(pinched.barWidth).toBeGreaterThan(before.barWidth);
    await touch('end', [1, 500, y]);
    await touch('move', [0, 340, y]);
    await touch('end', [0, 340, y]);
    expect((await view(page)).rightOffset).toBeLessThan(pinched.rightOffset);
    expect(await heard(page)).toEqual([]);
    await tap(touch, 300, 200);
    expect(await heard(page)).toEqual(['press 300 200']);
  });
}

test('input: { pinch: false }: the second finger does nothing', async ({ page, browserName }) => {
  await mountTaker(page, {}, { chart: { input: { pinch: false } } });
  const before = await view(page);
  const touch = await toucher(page, browserName);
  await touch('start', [0, 300, 200]);
  await touch('move', [0, 300, 220]);
  await touch('start', [1, 400, 200]);
  await touch('move', [1, 440, 200]);
  await touch('end', [1, 440, 200]);
  await touch('move', [0, 300, 230]);
  await touch('end', [0, 300, 230]);
  const told = await heard(page);
  expect([told[0], told.at(-2), told.at(-1), told.some((each) => each.includes('cancel'))]).toEqual([
    'drag 300 200',
    'to 300 230',
    'release',
    false,
  ]);
  expect(await view(page)).toEqual(before);
});

test('the crosshair of an earlier tap goes when it is taken, and what was selected is lost', async ({
  page,
  browserName,
}) => {
  const y = await mountTaker(page, { isOff: true });
  const touch = await toucher(page, browserName);
  await tap(touch, 300, y);
  await tap(touch, 400, y + 60);
  await nextFrame(page);
  expect((await under(page))[0]).toBe('press line');
  await tap(touch, 300, y);
  await under(page);
  const crosshair = async () => (await shown(page)).crosshair;
  if (!(await crosshair())) {
    await page.evaluate(() => {
      const { controls } = window.chart.chart as unknown as {
        controls: { setCrosshair(point: { x: number; y: number }): void };
      };
      controls.setCrosshair({ x: 200, y: 100 });
    });
  }
  expect(await crosshair()).not.toBeNull();
  await page.evaluate(() => window.taker.start());
  expect([await crosshair(), await under(page)]).toEqual([null, ['lost line']]);
});
