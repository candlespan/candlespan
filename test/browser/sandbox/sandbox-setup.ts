import type { Page } from '@playwright/test';
import type {} from './host.ts';

/** The real file. */
export const SEALED = '/sandbox.html';
/** The same without the sealing. The policy still keeps a text from becoming code. */
export const NOT_SEALED = '/test/browser/sandbox/not-sealed.html';

export async function openSandbox(page: Page, url = SEALED): Promise<void> {
  await page.goto('/test/browser/sandbox/host.html');
  await page.waitForFunction(() => Boolean(window.sandboxHost));
  const opened = await page.evaluate((url) => window.sandboxHost.open(url), url);
  if (opened !== 'hello') {
    throw new Error(opened);
  }
}

type Values = Record<string, (number | null)[]>;

/**
 * Each program in a Worker of its own, four at a time, `runs` times over the same bars. By name what every run gave: its values, the
 * text of its problem, or 'unreadable'.
 */
export function runAll(
  page: Page,
  programs: Readonly<Record<string, string>>,
  bars: number | Readonly<Record<string, number>>,
  runs = 1,
) {
  return page.evaluate(
    async ({ programs, bars, runs }) => {
      const { start, run, end, bars: made } = window.sandboxHost;
      const results: Record<string, (Values | string)[]> = {};
      const left = Object.entries(programs);
      const work = async () => {
        for (let next = left.shift(); next; next = left.shift()) {
          const [name, code] = next;
          const said: (Values | string)[] = (results[name] = []);
          const started = await start(code);
          if ('unreadable' in started) {
            said.push(
              started.unreadable?.text === '{problem}' ? 'unreadable' : (started.unreadable?.text ?? 'unreadable'),
            );
          }
          if ('unsafe' in started) {
            said.push(`unsafe: ${started.unsafe}`);
          }
          if (!('ready' in started)) {
            continue;
          }
          const list = made(typeof bars === 'number' ? bars : Math.max(1, bars[name]!));
          for (let i = 0; i < runs; i++) {
            // As the page asks again for bars that the Worker has: with all of them it would compare nothing.
            const ran = await run(started.worker, list, { from: i ? list.length - 1 : 0 });
            if ('values' in ran) {
              said.push(ran.values);
            } else {
              said.push('problem' in ran ? String(ran.problem.values?.problem ?? ran.problem.text) : 'ended');
            }
            // One that is told apart for good is ended by the page.
            if ('problem' in ran && ran.problem.text === 'gives other values each time') {
              break;
            }
          }
          await end(started.worker);
        }
      };
      await Promise.all([work(), work(), work(), work()]);
      return results;
    },
    { programs, bars, runs },
  );
}
