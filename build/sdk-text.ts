// Usage: node build/sdk-text.ts. Writes src/scripts/editor/sdk-text.ts: what an editor has to know to check a script, as texts.
// test/unit/scripts/sdk-text.test.ts fails when that file is not what this makes.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { NAMES } from '../src/run/globals.ts';

const at = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));
export const PLACE = at('src/scripts/editor/sdk-text.ts');

/** The types of a language that a browser of ours has, without anything of a page. */
const LIBS = [
  ...[
    'es5',
    'es2015.core',
    'es2015.collection',
    'es2015.iterable',
    'es2015.generator',
    'es2015.promise',
    'es2015.symbol',
    'es2015.symbol.wellknown',
  ],
  ...[
    'es2016.array.include',
    'es2017.object',
    'es2017.string',
    'es2018.regexp',
    'es2019.array',
    'es2019.object',
    'es2019.string',
    'es2019.symbol',
  ],
  ...[
    'es2020.string',
    'es2020.symbol.wellknown',
    'es2021.string',
    'es2022.array',
    'es2022.error',
    'es2022.object',
    'es2022.string',
    'es2022.regexp',
  ],
];

/** TypeScript brings them in a package of its own for each system, next to its program. */
function libsOf(names: readonly string[]): string {
  const require = createRequire(import.meta.url);
  const system = createRequire(require.resolve('typescript/package.json')).resolve(
    `@typescript/typescript-${process.platform}-${process.arch}/package.json`,
  );
  return names
    .map((name) => readFileSync(system.replace('package.json', `lib/lib.${name}.d.ts`), 'utf8'))
    .join('\n')
    .replaceAll('\r', '');
}

const TYPES = [
  // What TypeScript itself asks for.
  ...['Function', 'CallableFunction', 'NewableFunction', 'IArguments', 'TemplateStringsArray', 'ThisType'],
  // What people write in their own types.
  ...[
    'Record',
    'Partial',
    'Required',
    'Readonly',
    'Pick',
    'Omit',
    'Exclude',
    'Extract',
    'NonNullable',
    'Parameters',
    'ReturnType',
  ],
];

interface Statement {
  readonly text: string;
  /** Of a value, such as `declare var Math`. */
  readonly value: string | undefined;
  /** Of a type. */
  readonly type: string | undefined;
}

/** Each begins at the start of a line. One that ends its first line with a brace goes to the next brace at the start of a line, others over the lines that are set in. */
function statementsOf(source: string): Statement[] {
  const found = source.matchAll(
    /^(?:declare (?:var|function) (\w+)|(?:declare )?(?:interface|type) (\w+))(?:.*\{\n[^]*?^\}.*|.*(?:\n[ \t]+.*)*)/gm,
  );
  return [...found].map(([text, value, type]) => ({ text, value, type }));
}

/** What says something about a member that is taken away, or about a date or a language of the computer, goes too. */
const withoutMembers = (text: string) =>
  text
    .replace(/^ +\/\*\*(?:(?!\*\/)[\s\S])*\*\/\n(?= +(?:random\(\)|.*\b(?:Intl\.|Date\b)))/gm, '')
    .replace(/^ +(?:random\(\)|.*\b(?:Intl\.|Date\b)).*\n/gm, '');

/** The names that the sandbox leaves a script, and the types that those need. So the editor and the sandbox cannot disagree. */
export function globalsText(): string {
  const all = statementsOf(withoutMembers(libsOf(LIBS)));
  const kept = new Set(all.filter(({ value }) => value !== undefined && NAMES.has(value)));
  const wanted = new Set(TYPES);
  // A set also visits what is added on the way.
  for (const { text } of kept)
    for (const [name] of text.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/\b[A-Z]\w*/g)) wanted.add(name);
  for (const name of wanted) {
    for (const each of all) {
      if (each.type !== name || kept.has(each)) continue;
      kept.add(each);
      for (const [used] of each.text.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/\b[A-Z]\w*/g)) wanted.add(used);
    }
  }
  return all
    .filter((each) => kept.has(each))
    .map(({ text }) => text)
    .join('\n');
}

/** The two files of the SDK as one, without an import. */
function sdkSource(): string {
  const [types, functions] = ['sdk', 'sdk-functions'].map((name) =>
    readFileSync(at(`src/script/${name}.ts`), 'utf8'),
  ) as [string, string];
  return `${types}\n${functions.slice(functions.indexOf('/**'))}`;
}

/** As a file of its own, which a package has under this name. */
export function sdkTypes(): string {
  const source = sdkSource();
  return source.slice(source.indexOf('/**'));
}

/** As a module that an editor finds by its name. */
export const sdkText = () =>
  `declare module '@candlespan/scripts/sdk' {\n${sdkTypes().replaceAll('export declare ', 'export ')}}\n`;

/** How a script works, from the head of the file: what the types cannot say. */
const rulesText = () =>
  /^\/\/ How a script works:\n(?:\/\/.*\n)+/m
    .exec(sdkSource())![0]
    .replace(/^\/\/ ?/gm, '')
    .trim();

export const fileText = () => `// Written by build/sdk-text.ts, do not change it by hand.

/** The types of \`@candlespan/scripts/sdk\`. */
export const SDK = ${JSON.stringify(sdkText())}

/** What the types cannot say. */
export const RULES = ${JSON.stringify(rulesText())}

/** The names that a script can use besides. From TypeScript, Copyright (c) Microsoft Corporation, Apache License 2.0, shortened. */
export const GLOBALS = ${JSON.stringify(globalsText())}
`;

if (import.meta.main) writeFileSync(PLACE, fileText());
