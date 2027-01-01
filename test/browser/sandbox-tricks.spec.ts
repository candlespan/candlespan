// Programs that keep something for the next run, which would foretell a bar. This belongs to every update of the browsers, see src/run/seal.ts.
import { expect, test, type Page } from '@playwright/test';
import { tricks } from '../helpers/scripts/tricks.ts';
import { warmth } from '../helpers/scripts/warmth.ts';
import { NOT_SEALED, openSandbox, runAll } from './sandbox/sandbox-setup.ts';

const CAUGHT = 'gives other values each time';
const each = <T>(count: (name: string) => T) =>
  Object.fromEntries(Object.keys(tricks).map((name) => [name, count(name)]));

/** What the second run said. */
async function second(page: Page) {
  const found = await runAll(page, tricks, 50, 2);
  return each((name) => {
    const said = found[name]!.at(-1)!;
    return typeof said === 'string' ? said : said.v!.filter((value) => value !== null).length;
  });
}

test('none of 25 tricks tells a bar', async ({ page }) => {
  await openSandbox(page);
  // `using` is still new.
  const isKnown = await page.evaluate(() => {
    try {
      return Boolean(Function('using it = null'));
    } catch {
      return false;
    }
  });
  expect(await second(page)).toEqual(each((name) => (name.includes('using') && !isKnown ? 'unreadable' : 0)));
});

test('not sealed: 20 of them work, 21 in Firefox, and the comparison catches each one', async ({
  page,
  browserName,
}) => {
  await openSandbox(page, NOT_SEALED);
  // Closed by the engine, by the policy or by the way we build the text and the bars.
  const closed = ['the thrower of arguments.callee', 'a template text', 'the bars', 'a function of the library'];
  if (browserName !== 'firefox') {
    closed.push('the getter of error.stack');
  }
  expect(await second(page)).toEqual(each((name) => (closed.includes(name) ? 0 : CAUGHT)));
});

test('an honest script is never stopped by the comparison', async ({ page }) => {
  await openSandbox(page);
  const problems = await page.evaluate(async () => {
    const { start, run, bars } = window.sandboxHost;
    const started = await start(`const { script, sma, ema } = require('@candlespan/scripts/sdk')
      exports.default = script({ plots: { quick: {}, calm: {} }, start() { const quick = sma(5), calm = ema(20); return ({ close }) => ({ quick: quick(close), calm: calm(close) }) } })`);
    if (!('ready' in started)) {
      throw new Error(JSON.stringify(started));
    }
    const said: string[] = [];
    const ask = async (list: ReturnType<typeof bars>, from: number) => {
      const ran = await run(started.worker, list, { from });
      if (!('values' in ran)) {
        said.push(JSON.stringify(ran));
      }
    };
    let list = bars(505).slice(0, 500);
    await ask(list, 0);
    for (let price = 0; price < 200; price++) {
      list = [...list.slice(0, -1), { ...list.at(-1)!, close: 100 + price / 10, high: 200, low: 1 }];
      await ask(list, list.length - 1);
    }
    for (const bar of bars(505).slice(500)) {
      list = [...list, bar];
      await ask(list, list.length - 1);
    }
    // Older ones in front: all of it again.
    const older = bars(50).map((bar) => ({ ...bar, time: bar.time - 50 * 60_000 }));
    await ask([...older, ...list], 0);
    await ask([...older, ...list], 0);
    return said;
  });
  expect(problems).toEqual([]);
});

test('what the engine has compiled: a script that counts it is stopped', async ({ page }) => {
  await openSandbox(page);
  const { warm } = await runAll(page, { warm: warmth(49) }, 50, 5);
  expect(warm!.at(-1)).toBe(CAUGHT);
});
