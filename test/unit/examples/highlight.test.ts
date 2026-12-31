import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { pieces } from '../../../examples/gallery/highlight.ts';

const kindsOf = (code: string, isHtml = false) =>
  [...pieces(code, isHtml)].flatMap(({ text, kind }) => (kind ? [`${kind} ${text}`] : []));

test('comments, texts, words and numbers', () => {
  expect(
    kindsOf(`import { a } from 'b' // it's 5\nconst c = { type: "http://d", of: 1_000.5, x: y.default, z: \`\${1}\` }`),
  ).toEqual([
    'word import',
    'word from',
    "string 'b'",
    "comment // it's 5",
    'word const',
    'string "http://d"',
    'number 1_000.5',
    'string `${1}`',
  ]);
  expect(kindsOf('<!-- "a" --><p class="b">it\'s</p>', true)).toEqual([
    'comment <!-- "a" -->',
    'word <p',
    'string "b"',
    'word </p',
  ]);
});

test('every file of the examples stays as it is to the letter', () => {
  const root = new URL('../../../examples/gallery/', import.meta.url);
  const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((path) => /\.(ts|html)$/.test(path));
  expect(files.length).toBeGreaterThan(20);
  for (const path of files) {
    const code = readFileSync(new URL(path, root), 'utf8');
    const all = [...pieces(code, path.endsWith('.html'))];
    expect(all.map(({ text }) => text).join('')).toBe(code);
    // A quote that begins in the wrong place leaves another one over.
    if (path.endsWith('.ts') && path !== 'highlight.ts') {
      expect(all.filter(({ kind, text }) => !kind && /['"`]/.test(text))).toEqual([]);
    }
  }
});
