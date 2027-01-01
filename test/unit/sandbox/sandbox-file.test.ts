import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { beforeAll, expect, test } from 'vitest';
import { fileOf, sandboxFile } from '../../../build/sandbox-file.ts';

let file = '';
beforeAll(async () => void (file = await sandboxFile()));

const scripts = () =>
  [...file.matchAll(/<script([^>]*)>([^]*?)<\/script[^>]*>/gi)].map(([, attributes, text]) => ({
    attributes,
    text: text!,
  }));

test('the policy has the hash of the only script that runs, and allows nothing else', () => {
  expect(scripts().map(({ attributes }) => attributes)).toEqual([
    ' type="text/plain" id="worker"',
    ' type="text/plain" id="compiler"',
    '',
  ]);
  const hash = createHash('sha256').update(scripts()[2]!.text).digest('base64');
  expect(file.split('\n').slice(0, 4)).toEqual([
    '<!doctype html>',
    '<meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${hash}'; worker-src blob:">`,
    '<title>candlespan</title>',
  ]);
});

test('the part of the Worker begins with the strict mode and ses, and ends with ours', () => {
  const { text } = scripts()[0]!;
  expect(text.startsWith("'use strict';\n")).toBe(true);
  expect(text).toContain('lockdown');
  expect(text).toContain('candlespan');
});

test('the license texts of all packages in it, in one comment at the end', () => {
  const [, comment] = /<!--([^]*)-->\n$/.exec(file)!;
  const names = ['LICENSE', ...['aura', 'caja', 'corejs', 'v8'].map((name) => `LICENSE-${name}`)];
  for (const name of names) {
    expect(comment).toContain(readFileSync(`node_modules/ses/${name}`, 'utf8'));
  }
  expect(
    readdirSync('node_modules/ses')
      .filter((name) => /licen[cs]e|notice/i.test(name))
      .sort(),
  ).toEqual(names);
  for (const name of ['sucrase', '@jridgewell/gen-mapping', 'lines-and-columns', 'ts-interface-checker']) {
    expect(comment).toContain(readFileSync(`node_modules/${name}/LICENSE`, 'utf8'));
  }
  expect(file.match(/<!--/g)).toHaveLength(1);
});

test('the same twice, no name of a test in it, and not larger than a page can bear', async () => {
  expect(await sandboxFile()).toBe(file);
  expect(file).not.toMatch(/not-sealed|FileChanges|not in a test/);
  expect(gzipSync(file).length).toBeLessThan(115_000);
});

test('what would end its script or its comment throws', () => {
  for (const text of ['a</script', 'a</SCRIPT>', 'a<!--']) {
    expect(() => fileOf(text, '', '', '')).toThrow('cannot stand');
    expect(() => fileOf('', text, '', '')).toThrow('cannot stand');
    expect(() => fileOf('', '', text, '')).toThrow('cannot stand');
  }
  for (const text of ['a-->', 'a--!>']) {
    expect(() => fileOf('', '', '', text)).toThrow('license');
  }
  expect(fileOf('a', 'b', 'c', 'd', false)).not.toContain('Policy');
});
