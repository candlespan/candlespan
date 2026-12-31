// The line that a trader reads for a mistake, in each engine.
import { expect, test, type Page } from '@playwright/test';
import { open } from './chart-setup.ts';

/** A program of these lines, after one that takes our functions. So the first of them is line 2. */
const lines = (...own: string[]) => ["const { script, ema } = require('@candlespan/scripts/sdk')", ...own].join('\n');
const plots = "plots: { value: { type: 'line' } }";

async function ask(page: Page, code: string) {
  return page.evaluate(async (code) => {
    const begin = performance.now();
    const answer = await window.sandboxRuns.ask(`mistake-${begin}`, code, window.scriptBars);
    if (typeof answer === 'string' || answer.type !== 'problem') {
      return { text: JSON.stringify(answer).slice(0, 200), line: 0, after: 0 };
    }
    const { text, values = {} } = answer.problem;
    return { text: String(values.problem ?? text), line: answer.line, after: performance.now() - begin };
  }, code);
}

test.beforeEach(async ({ page }) => {
  await open(page);
  await page.evaluate(async () => {
    window.sandboxRuns = window.harness.createRuns('/sandbox.html', { limit: 5000 });
    window.scriptBars = window.harness.generateBars(20, { step: 60_000 });
    await window.sandboxRuns.ask('first', '', window.scriptBars);
  });
});

const inRun: Record<string, { code: string; line: number; text: RegExp }> = {
  'an error of the engine': {
    code: lines(
      `exports.default = script({ ${plots}, start() {`,
      '  return (bar) => {',
      '    return { value: bar.nothing.close }',
      '  }',
      '} })',
    ),
    line: 4,
    text: /^TypeError: /,
  },
  'an error of the script': {
    code: lines(`exports.default = script({ ${plots}, start() {`, "  throw new Error('no volume')", '} })'),
    line: 3,
    text: /^Error: no volume$/,
  },
  'a wrong call of a function of ours': {
    code: lines(
      `exports.default = script({ ${plots}, start() {`,
      '  const a = 1',
      "  const average = ema('x')",
      '  return ({ close }) => ({ value: average(close) })',
      '} })',
    ),
    line: 4,
    text: /length/,
  },
  'in a callback': {
    code: lines(
      'const broken = () => [1].map(() => null.x)',
      `exports.default = script({ ${plots}, start() {`,
      '  return () => ({ value: broken() })',
      '} })',
    ),
    line: 2,
    text: /^TypeError: /,
  },
  'a full stack': {
    code: lines(
      'const deep = () => deep() + 1',
      `exports.default = script({ ${plots}, start: () => () => ({ value: deep() }) })`,
    ),
    line: 2,
    text: /^(RangeError|InternalError): /,
  },
};
for (const [name, { code, line, text }] of Object.entries(inRun)) {
  test(`${name}: line ${line}`, async ({ page }) => {
    expect(await ask(page, code)).toMatchObject({ line, text: expect.stringMatching(text) as unknown });
  });
}

test('a program that cannot be read: at once, in Chromium with its line', async ({ page, browserName }) => {
  const good = `exports.default = script({ ${plots}, start: () => () => ({ value: 1 }) })`;
  const programs = {
    'a bracket too many': lines(good, 'const a = [1, 2))'),
    'let twice': lines('let a = 1', 'let a = 2', good),
    'const without a value': lines(good, 'const a'),
    'a wrong regex': lines(good, 'const a = /(/'),
    'a bracket that is not closed': lines(good, 'const a = {'),
  };
  for (const [name, code] of Object.entries(programs)) {
    const { text, line, after } = await ask(page, code);
    expect(after, name).toBeLessThan(1000);
    if (browserName !== 'chromium') {
      expect({ text, line }, name).toEqual({
        text: expect.stringMatching(/^cannot be read, look for/) as unknown,
        line: null,
      });
    } else {
      expect({ text, line }, name).toEqual({
        text: expect.stringMatching(/^SyntaxError: /) as unknown,
        line: name === 'a bracket that is not closed' ? 4 : 3,
      });
    }
  }
});

test('other ends of a line, a separator in a text, and a comment at the end', async ({ page }) => {
  const thrown = `exports.default = script({ ${plots}, start() { throw new Error('here') } })`;
  expect(await ask(page, lines('const a = 1', thrown).replaceAll('\n', '\r\n'))).toMatchObject({
    line: 3,
    text: 'Error: here',
  });
  // An engine counts it as the end of a line, also in a text.
  expect(await ask(page, lines("const a = '\u2028'", thrown))).toMatchObject({ line: 4, text: 'Error: here' });
  expect(await ask(page, lines(thrown, '// the end'))).toMatchObject({ line: 2, text: 'Error: here' });
});

test('200 kB: it starts, and its mistake is in line 5,000', async ({ page }) => {
  const filling = Array.from({ length: 4998 }, (_, i) => `const name${i} = 'some text of a line ${i}'`);
  const code = lines(...filling, `exports.default = script({ ${plots}, start() { throw new Error('far') } })`);
  expect(code.length).toBeGreaterThan(200_000);
  expect(await ask(page, code)).toMatchObject({ line: 5000, text: 'Error: far' });
});
