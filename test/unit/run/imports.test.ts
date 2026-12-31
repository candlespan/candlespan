import { expect, test } from 'vitest';
import { importLine } from '../../../src/run/imports.ts';

test('refused, each with its line', () => {
  const ways = [
    'import("x")',
    'import ("x")',
    'import\n("x")',
    'import/* a */("x")',
    'import// a\n("x")',
    'import<!-- a\n("x")',
    'import\n--> a\n("x")',
    'import.meta',
    'import.source("x")',
    'import.defer("x")',
    'const a = 5; import("x")',
    'const a = /[//]/; import("x")',
    'f() // import(x)',
  ];
  ways.forEach((way, i) => expect(importLine(`${'const b = 5\n'.repeat(i)}${way}`), way).toBe(i + 1));
});

test.each(['import./**/source("x")', 'import.//\nsource("x")', 'import./**/defer("x")'])(
  'refused with a comment in between: %j',
  (code) => {
    expect(importLine(code)).toBe(1);
  },
);

test.each(['\n', '\r', '\r\n', '\u2028', '\u2029'])('a line ends at %j', (end) => {
  expect(importLine(`a${end}b${end}import("x")`)).toBe(3);
  expect(importLine(`// import("x")${end}import("x")`)).toBe(2);
});

test.each([
  '// levels that I import (by hand)',
  '  \t// import("x"), import("y")\n  // import("x")\nconst a = 5',
  'important(x)',
  'reimport(x)',
  'import',
  'const text = "import"',
])('passes: %j', (code) => {
  expect(importLine(code)).toBeNull();
});

test.each([
  ['`\n// ${import("x")}\n`', 2],
  ['`\n// `; import("x")', 2],
  ['\'a\\\n// \' + import("x")', 2],
  ['"a\\\n// " + import("x")', 2],
  ['/* \n// */ import("x")', 2],
  ["// a\u2028import('x')", 2],
])('a // in a text over several lines, or behind a comment, is refused: %j', (code, line) => {
  expect(importLine(code)).toBe(line);
});

test.each([
  ['/*\n// import( */ import("x")', 2],
  ['/*/\n// import( */ import("x")', 2],
  ['/*\n// import( */ import\n("x")', 2],
  ['`\n// import( ${import("x")}`', 2],
  ['`\n// import( `; import("x")', 2],
  ['"a\\\n// import( " + import("x")', 2],
  ["'a\\\r\n// import( ' + import('x')", 2],
  ['"a\u2028// import( " + import("x")', 2],
  ['/*\n// import( */\nimport("x")', 3],
])('nor does an import() in front of the end of that text or comment hide the one behind it: %j', (code, line) => {
  expect(importLine(code)).toBe(line);
});

test.each([
  '// import(a) `b` */ ${c} import(d)\n/* e */ `f`',
  '/* a */ `b`\n// import("x"), import("y")',
  '/*\n// import( */ const a = 5',
])('a comment with the word in it twice, or with code behind it, still passes: %j', (code) => {
  expect(importLine(code)).toBeNull();
});

test('250,000 characters of "import( " in one comment, and in 20,000 of them: null within 1 s', () => {
  const start = performance.now();
  expect(importLine(`// ${'import( '.repeat(31_250)}`)).toBeNull();
  expect(importLine('// import( \n'.repeat(20_000))).toBeNull();
  expect(importLine(`/*${'\n// import( */ '.repeat(17_000)}`)).toBeNull();
  // Only tells it from minutes.
  expect(performance.now() - start).toBeLessThan(1000);
});
