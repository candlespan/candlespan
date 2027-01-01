import { expect, test } from 'vitest';
import { compiled } from '../../../src/sandbox/compiled.ts';

const problem = (text: string, line: number | null) => ({ problem: { text, line } });
const HIDDEN = 'has a hidden sign, so something else could run than what is shown';

test('the types are gone, and every line keeps its number', () => {
  const source =
    "import { script, type ScriptBar } from '@candlespan/scripts/sdk'\r\ntype A = {\r\n  a: 1\r\n}\r\nconst b: number = 1\r\nexport default script({})";
  const { code } = compiled(source) as { code: string };
  expect(code).toContain("require('@candlespan/scripts/sdk')");
  expect(code.split('\n')[4]).toMatch(/^const b *= 1\r$/);
});

test('a mistake has its line and column', () => {
  expect(compiled('const a = 1\nconst b = {')).toEqual({
    problem: { text: '{problem}', values: { problem: 'Unexpected token, expected ","' }, line: 2, column: 12 },
  });
});

test('a sign that hides what runs: each of them, with its line', () => {
  for (const sign of ['\u202a', '\u202e', '\u2066', '\u2069', '\u2028', '\u2029', '\r']) {
    expect([JSON.stringify(sign), compiled(`a\r\n\n// b ${sign} c()`)]).toEqual([
      JSON.stringify(sign),
      problem(HIDDEN, 3),
    ]);
  }
  for (const name of ['a\u200bb', 'a\u200c', '\u200db', '$\u2060', '\ufeff_']) {
    expect(compiled(`let ${name} = 1`)).toEqual(problem(HIDDEN, 1));
  }
});

test('a letter without a width in a name, in every place where a name can stand', () => {
  for (const sign of ['\u3164', '\uffa0', '\u115f', '\u034f', '\ufe00', '\ufe0f', '\u180b', '\u{e0100}']) {
    for (const code of [`let stop${sign} = 1`, `a.b${sign} = 1`, `class A { #b${sign} = 1 }`, `f(\`\${да${sign}}\`)`]) {
      expect([JSON.stringify(sign), code, compiled(`// one\r\n${code}`)]).toEqual([
        JSON.stringify(sign),
        code,
        problem(HIDDEN, 2),
      ]);
    }
  }
  expect(compiled('let да\u200d = 1')).toEqual(problem(HIDDEN, 1));
  // One alone is a whole name.
  for (const sign of ['\u3164', '\uffa0', '\u115f', '\u1160']) {
    expect(compiled(`const { up, ${sign} } = shift`)).toEqual(problem(HIDDEN, 1));
  }
});

test('three operators that begin a comment in a script of the browser', () => {
  const text = 'a comment begins here, write a space after "<"';
  expect(compiled('const lot = 100\n<!--risk ? 1 : 0')).toEqual(problem(text, 2));
  // Also not where the types have stood between them.
  for (const source of ['const a = b < !--c', 'const a = b < <number>!--c', 'const a = b </**/<number>!--c']) {
    expect((compiled(source) as { code: string }).code).not.toContain('<!--');
  }
  // The other sign for a comment does not get through the compiler at the beginning of a line.
  for (const source of [
    'a\n-->b',
    'a /*\n*/ -->b',
    'let y = f<\nnumber>-->0',
    'let y = x as\nnumber-->0',
    'let y = x!\n-->0',
  ]) {
    expect(compiled(source)).toHaveProperty('problem');
  }
});

test('a few kB that become a program of many MB never leave the sandbox', () => {
  const source = `import { sma as a } from '${'x'.repeat(3000)}'\n${'a;'.repeat(3000)}`;
  expect(compiled(source)).toEqual({
    problem: { text: 'becomes a program of more than {size}', values: { size: '250 kB' }, line: null },
  });
});

test('texts in every language, and emojis, are no hidden signs', () => {
  for (const text of [
    'می\u200cخواهم',
    '👩\u200d💻',
    'שלום \u200f',
    'क्\u200dष',
    '日本語',
    '1\ufe0f\u20e3 ❤\ufe0f',
    '葛\u{e0100}',
  ]) {
    expect(compiled(`// ${text}\nconst a = '${text}'`)).toHaveProperty('code');
  }
});
