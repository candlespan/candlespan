// Programs that never end, in real Workers: each is stopped, and the page and the other scripts go on meanwhile.
import { expect, test, type Page } from '@playwright/test';
import { endless, programOf } from '../helpers/scripts/endless.ts';
import { open } from './chart-setup.ts';

const CLOSES = programOf('return ({ close }) => ({ value: close })');
const tooSlow = { type: 'problem', problem: { text: 'stopped, too slow' }, again: 'press' };
/** Far more than a busy machine holds up a page that nothing hangs in. */
const LIMIT = 1000;
const values = { type: 'values', values: { value: expect.anything() as unknown } };

async function start(page: Page, limit: number, bars = 200, isHidden = false): Promise<void> {
  await open(page);
  await page.evaluate(
    async ({ limit, bars, isHidden, code }) => {
      window.sandboxRuns = window.harness.createRuns('/sandbox.html', { limit, visible: () => !isHidden });
      window.scriptBars = window.harness.generateBars(bars, { step: 60_000 });
      // So the times of a test do not have the start of the sandbox in them.
      await window.sandboxRuns.ask('closes', code, window.scriptBars.slice(0, 10));
    },
    { limit, bars, isHidden, code: CLOSES },
  );
}

const names = Object.keys(endless);
for (let i = 0; i < names.length; i += 3) {
  const three = names.slice(i, i + 3);
  test(`stopped, while the page and another script go on: ${three.join(' | ')}`, async ({ page }) => {
    await start(page, LIMIT);
    const result = await page.evaluate(
      async ({ codes, closes }) => {
        const { sandboxRuns: runs, scriptBars: bars } = window;
        let last = performance.now();
        let pause = 0;
        const watch = setInterval(() => {
          const now = performance.now();
          pause = Math.max(pause, now - last);
          last = now;
        }, 5);
        let hang = codes.length;
        const begin = performance.now();
        const stopped = Promise.all(
          codes.map(async (code, i) => {
            const answer = await runs.ask(`endless-${i}`, code, bars);
            hang--;
            return { answer, after: performance.now() - begin };
          }),
        );
        let others = 0;
        let slowest = 0;
        while (hang) {
          const asked = performance.now();
          const answer = await runs.ask('closes', closes, bars);
          if (typeof answer === 'string' || answer.type !== 'values') {
            throw new Error(JSON.stringify(answer));
          }
          slowest = Math.max(slowest, performance.now() - asked);
          others++;
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
        clearInterval(watch);
        return { stopped: await stopped, pause, others, slowest };
      },
      { codes: three.map((name) => endless[name]!), closes: CLOSES },
    );
    for (const { answer, after } of result.stopped) {
      expect(answer).toMatchObject(tooSlow);
      expect(after).toBeGreaterThan(LIMIT);
      // And not only by the 10 s for a Worker that does not begin.
      expect(after).toBeLessThan(10_000);
    }
    // One that hangs in the thread of the page would hold it for all of the limit, and so would one that the other script waits for.
    expect(result.pause).toBeLessThan(LIMIT * 0.7);
    expect(result.others).toBeGreaterThan(3);
    expect(result.slowest).toBeLessThan(LIMIT * 0.7);
  });
}

test('after it was stopped the same version works over fewer bars, in a new Worker', async ({ page }) => {
  await start(page, 300);
  const code = programOf('let n = 0; return ({ close }) => { if (++n === 100) for (;;); return { value: close } }');
  const answers = await page.evaluate(async (code) => {
    const { sandboxRuns: runs, scriptBars: bars } = window;
    return [
      await runs.ask('late', code, bars),
      await runs.ask('late', code, bars.slice(0, 50)),
      await runs.ask('late', code, bars),
    ];
  }, code);
  expect(answers).toMatchObject([tooSlow, values, tooSlow]);
});

test('a loop that ends by itself is none', async ({ page }) => {
  await start(page, 5000);
  const code = programOf(
    'let sum = 0; for (let i = 0; i < 1e8; i++) sum += i % 7; return ({ close }) => ({ value: close + sum * 0 })',
  );
  expect(await page.evaluate((code) => window.sandboxRuns.ask('long', code, window.scriptBars), code)).toMatchObject(
    values,
  );
});

test('on a hidden page only a tenth of the time counts', async ({ page }) => {
  await start(page, 300, 200, true);
  const { answer, after } = await page.evaluate(async (code) => {
    const begin = performance.now();
    return {
      answer: await window.sandboxRuns.ask('hidden', code, window.scriptBars),
      after: performance.now() - begin,
    };
  }, endless['for (;;)']!);
  expect(answer).toMatchObject(tooSlow);
  expect(after).toBeGreaterThan(2500);
  expect(after).toBeLessThan(8000);
});

test('two averages over 50,000 bars: none of 20 prices is stopped', async ({ page }) => {
  await start(page, 1000, 50_000);
  const code = programOf(
    'const quick = ema(10), calm = ema(30); return ({ close }) => ({ value: quick(close) - calm(close) })',
  );
  const types = await page.evaluate(async (code) => {
    const types: string[] = [];
    let bars = window.scriptBars;
    for (let price = 0; price < 20; price++) {
      bars = [...bars.slice(0, -1), { ...bars.at(-1)!, close: 100 + price, high: 500, low: 1 }];
      const answer = await window.sandboxRuns.ask('many', code, bars);
      types.push(typeof answer === 'string' ? answer : answer.type);
    }
    return types;
  }, code);
  expect(types).toEqual(Array(20).fill('values'));
});

test('destroyed while one hangs: no iframe is left, and the page closes', async ({ page }) => {
  await start(page, 10_000);
  await page.evaluate((code) => {
    void window.sandboxRuns.ask('hangs', code, window.scriptBars);
    return new Promise((resolve) => setTimeout(resolve, 300));
  }, endless['for (;;)']!);
  await page.evaluate(() => window.sandboxRuns.runs.destroy());
  await expect(page.locator('iframe')).toHaveCount(0);
  const begin = Date.now();
  await page.close();
  expect(Date.now() - begin).toBeLessThan(5000);
});
