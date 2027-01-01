import { expect, test } from 'vitest';
import { nameIn, renamed } from '../../../src/scripts/name-in.ts';

test('a new name takes the place of the old one, and nothing else changes', () => {
  const source = "script({\n  name: 'Trend', // 'Trend'\n  inputs: { a: { label: 'Trend' } } })";
  expect(renamed(source, 'Slope')).toBe(
    "script({\n  name: 'Slope', // 'Trend'\n  inputs: { a: { label: 'Trend' } } })",
  );
});

test('a long text without a name takes no time', () => {
  const begin = performance.now();
  for (const part of ["name: '", 'name:  ', 'name: `a']) {
    nameIn(part.repeat(28_000));
  }
  expect(performance.now() - begin).toBeLessThan(1000);
});

test.each([
  ["name: 'A'", "Bob's", `name: "Bob's"`],
  ['name: "A"', 'the "big" one', `name: 'the "big" one'`],
  ['name: `A`', 'B', 'name: `B`'],
  ["name:'A'", 'B', "name:'B'"],
  ["name: 'Bill\\'s trend', a: 'b'", 'Pace', "name: 'Pace', a: 'b'"],
  ["name: 'A\\\\', a: 'b'", 'Pace', "name: 'Pace', a: 'b'"],
])('%s, %s: in quotes that it does not have', (source, name, after) => {
  expect(renamed(source, name)).toBe(after);
  expect(nameIn(after)).toBe(name);
});

test.each([
  ["name: 'Bill\\'s trend'", "Bill's trend"],
  ['name: "a \\\\ b"', 'a \\ b'],
])('%s has the name that the script says', (source, name) => expect(nameIn(source)).toBe(name));

test.each([
  ['no name in the text', 'script({ name: title })', 'B'],
  ['no name', "name: 'A'", ''],
  ['both quotes', "name: 'A'", `'"`],
  ['a sign that begins another one', "name: 'A'", 'a\\'],
  ['code', 'name: `A`', '${alert(1)}'],
])('%s: not with us', (_, source, name) => expect(renamed(source, name)).toBeNull());
