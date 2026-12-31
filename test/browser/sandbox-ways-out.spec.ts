// Programs that try to get out, in Workers of the real file. The same ones run in Node, which has neither the names of a Worker nor the
// other engines. This belongs to every update of the browsers, see src/run/seal.ts.
import { expect, test } from '@playwright/test';
import { NAMES } from '../../src/run/globals.ts';
import { oddPrograms } from '../helpers/scripts/odd-programs.ts';
import { reach } from '../helpers/scripts/reach.ts';
import { triesOf, waysOut } from '../helpers/scripts/ways-out.ts';
import { NOT_SEALED, openSandbox, runAll } from './sandbox/sandbox-setup.ts';

const programs = Object.fromEntries(waysOut.map(({ name, code }) => [name, code]));
const tries = Object.fromEntries(waysOut.map(({ name, tries }) => [name, tries]));

test('every way out: no value, or the program does not start', async ({ page, browserName }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => void errors.push(String(error)));
  await openSandbox(page);
  const inside = page.frames()[1]!;
  const look = () => [
    Object.getOwnPropertyNames(window).sort().join(),
    document.documentElement.outerHTML.length,
    document.body?.children.length ?? 0,
  ];
  const before = [await page.evaluate(look), await inside.evaluate(look)];
  const found = await runAll(page, programs, tries);
  expect(found).toEqual(
    Object.fromEntries(
      waysOut.map(({ name, ends, tries }) => [
        name,
        [ends === 'unreadable' ? 'unreadable' : { open: Array(tries).fill(0) }],
      ]),
    ),
  );
  // Nothing has changed around them.
  expect([await page.evaluate(look), await inside.evaluate(look)]).toEqual(before);
  // WebKit tells the page of each program that it cannot read.
  expect(errors.filter((error) => browserName !== 'webkit' || !error.startsWith('SyntaxError: '))).toEqual([]);
});

test('in a file that is not sealed they find something', async ({ page, browserName }) => {
  await openSandbox(page, NOT_SEALED);
  const found = await runAll(page, programs, tries);
  const open = Object.entries(found).flatMap(([name, [said]]) => {
    const bars = typeof said === 'object' ? said.open!.flatMap((value, i) => (value ? [i] : [])) : [];
    return bars.length ? [[name, bars] as const] : [];
  });
  const { 'names of a Worker': names, ...others } = Object.fromEntries(open);
  expect(names!.length).toBeGreaterThan(50);
  // The rest makes code of a text, or ends our function: the policy and the way the text is built close that.
  expect(others).toEqual({
    'eval, direct and indirect': [2],
    'all names that are left': [0, 1, 2],
    ...(browserName === 'chromium' && { 'frames of a stack as objects': [0, 1, 3] }),
    captureStackTrace: [0],
    'changing what everybody uses': Array.from({ length: 20 }, (_, i) => i),
    'WebAssembly by an error or a buffer': [0, 1],
  });
});

test('odd programs: each comes to its end, and the next one works', async ({ page }) => {
  await openSandbox(page);
  const found = await runAll(
    page,
    Object.fromEntries(Object.entries(oddPrograms).map(([name, { code }]) => [name, code])),
    3,
  );
  for (const [name, { gives, or }] of Object.entries(oddPrograms)) {
    const [said] = found[name]!;
    if (or && typeof said === 'string') {
      expect(said, name).toMatch(or);
    } else if (gives instanceof RegExp) {
      expect(said, name).toMatch(gives);
    } else {
      expect(typeof said === 'object' ? said.value!.map((value) => value !== null) : said, name).toEqual(gives);
    }
  }
  // An average of one bar is its close, as the other one gives it.
  const [atTheEnd] = found['a function of the library at the end of the stack']!;
  if (typeof atTheEnd === 'object') {
    expect(atTheEnd).toEqual(found['a rejection that nobody handles']![0]);
  }
});

test('all that can be reached is frozen', async ({ page }) => {
  await openSandbox(page);
  const { sealed } = await runAll(page, { sealed: reach }, 1);
  const [{ reached, ...wrong }] = sealed as [Record<string, number[]>];
  expect(reached![0]).toBeGreaterThan(400);
  expect(wrong).toEqual({ open: [0], kept: [0], odd: [0] });
});

test('of all names of a Worker 27 are left, and numbers that cannot be deleted', async ({ page, browserName }) => {
  await openSandbox(page);
  const names = await page.evaluate(async () => {
    const code = `const names = new Set()
      for (let object = globalThis; object; object = Object.getPrototypeOf(object)) for (const name of Object.getOwnPropertyNames(object)) names.add(name)
      postMessage([...names])`;
    const worker = new Worker(URL.createObjectURL(new Blob([code])));
    return new Promise<string[]>((resolve) => (worker.onmessage = ({ data }) => resolve(data as string[])));
  });
  expect(names.length).toBeGreaterThan(300);
  // Object.prototype stays, and every object has those.
  const asked = names.filter((name) => !(name in Object.prototype) && name !== 'undefined');
  const { all } = await runAll(
    page,
    { all: triesOf(asked.map((name) => `typeof ${name} === 'undefined' ? undefined : 1`)) },
    asked.length,
  );
  const left = asked.filter((_, i) => (all![0] as Record<string, number[]>).open![i]);
  const lasting = browserName === 'chromium' ? ['PERSISTENT', 'TEMPORARY'] : [];
  expect(left.sort()).toEqual([...NAMES, ...lasting].filter((name) => name !== 'undefined').sort());
});

test.describe('a browser in Turkish', () => {
  test.use({ locale: 'tr-TR' });
  test('plain letters and numbers', async ({ page }) => {
    await openSandbox(page);
    const tries = [
      "'i'.toLocaleUpperCase('tr') === 'I'",
      "'i'.toLocaleUpperCase() === 'I'",
      "(1234.5).toLocaleString('de-DE') === '1234.5'",
      "(1234.5).toLocaleString() === '1234.5'",
    ];
    const { plain } = await runAll(page, { plain: triesOf(tries.map((code) => `${code} || null`)) }, 4);
    expect(plain).toEqual([{ open: [1, 1, 1, 1] }]);
  });
});
