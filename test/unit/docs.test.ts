// What the documents show and where they point. Their code is compiled as it stands there.
import { execFileSync } from 'node:child_process';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { entries } from '../../build/packages.ts';
import { builtIn } from '../../src/indicators.ts';
import { copiesOf, deadLinks, documents, samplesOf, type Document } from '../helpers/documents.ts';

const root = fileURLToPath(new URL('../../', import.meta.url));

/** The errors of the compiler. A place in them is the one in the document: `docs/modules.md.30.ts(34,5)` is line 34. */
function typecheck(documents: Document[]): string {
  const directory = realpathSync(mkdtempSync(join(tmpdir(), 'candlespan-docs-')));
  try {
    const options = {
      target: 'es2022',
      lib: ['es2022', 'dom', 'dom.iterable'],
      types: [],
      jsx: 'react-jsx',
      strict: true,
      module: 'esnext',
      moduleResolution: 'bundler',
      moduleDetection: 'force',
      noEmit: true,
      verbatimModuleSyntax: true,
      allowImportingTsExtensions: true,
      // As in a new project of Vite, where people try a sample first.
      noUnusedLocals: true,
      noUnusedParameters: true,
      erasableSyntaxOnly: true,
      experimentalDecorators: true, // as in one of Angular
      paths: {
        ...Object.fromEntries(entries.map(({ name, source }) => [name, [root + source]])),
        'candlespan-module-high-low': [`${root}examples/modules/high-low.ts`],
      },
    };
    writeFileSync(join(directory, 'tsconfig.json'), JSON.stringify({ compilerOptions: options, include: ['.'] }));
    symlinkSync(join(root, 'node_modules'), join(directory, 'node_modules'));
    // Their samples import what the reader has copied before.
    for (const document of documents) {
      for (const { from, to } of copiesOf(document)) {
        cpSync(root + from, join(directory, dirname(document.path), to), { recursive: true });
      }
    }
    writeFileSync(join(directory, 'css.d.ts'), "declare module '*.css'\n");
    for (const { path, line, language, code } of documents.flatMap(samplesOf)) {
      if (!/^tsx?$/.test(language)) {
        continue; // test/package-docs.ts compiles those for Vue and Svelte, and the templates in those for Angular
      }
      const file = join(directory, `${path}.${line}.${language}`);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, '\n'.repeat(line - 1) + code);
    }
    execFileSync(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), '-p', directory], {
      cwd: directory,
      encoding: 'utf8',
    });
    return '';
  } catch (error) {
    const { stdout } = error as { stdout?: string };
    // Without those in our sources, which have a check and settings of their own.
    return stdout ? stdout.replace(/^\.\..*\n( .*\n)*/gm, '') : String(error);
  } finally {
    rmSync(directory, { recursive: true });
  }
}

/** Where code begins or ends in a way that `samplesOf` does not know, so that nobody would look at the code. */
function oddFences({ path, text }: Document): string[] {
  let inside = false;
  return text.split('\n').flatMap((line, i) => {
    if (!/```|~~~/.test(line)) {
      return [];
    }
    inside = !inside;
    return (inside ? /^```(ts|tsx|vue|svelte|sh|html|css|json|md|nginx)$/ : /^```$/).test(line)
      ? []
      : [`${path}:${i + 1}: ${line}`];
  });
}

test('every sample compiles', () => {
  expect(documents.flatMap(oddFences)).toEqual([]);
  expect(typecheck(documents)).toBe('');
});

test('code that no test would look at is found', () => {
  const found = (...lines: string[]) => oddFences({ path: 'a.md', text: lines.join('\n') });
  expect(found('```ts', 'code', '```', '', '```sh', 'code', '```')).toEqual([]);
  for (const odd of ['```typescript', '```js', '```', '```ts title="a.ts"', '~~~ts', '  ```ts', '- ```ts', '> ```ts']) {
    expect(found('Text', odd, 'code', odd.replace(/\w.*/, ''))).toContain(`a.md:2: ${odd}`);
  }
});

test('the Datafeed that a broker implements from the document is the one of the library', () => {
  const page = documents.find(({ path }) => path === 'docs/datafeed.md')!;
  const { line } = samplesOf(page).find(({ code }) => code.includes('export interface Datafeed'))!;
  const code = [
    "import type { Datafeed } from '@candlespan/core'",
    `import type { Datafeed as Shown } from './docs/datafeed.md.${line}.ts'`,
    // Stricter than assignable, which allows an optional field more or less.
    'type Same = (<T>() => T extends Shown ? 1 : 2) extends <T>() => T extends Datafeed ? 1 : 2 ? true : false',
    'export const same: Same = true',
  ];
  const compare = { path: 'compare.md', text: ['```ts', ...code, '```', ''].join('\n') };
  expect(typecheck([page, compare])).toBe('');
  for (const [real, other] of [
    ['onDisconnect()', 'onDisconnected()'],
    ['limit: number', 'count: number'],
    ['before?: number | undefined', 'until?: number | undefined'],
  ] as const) {
    const old = { ...page, text: page.text.replace(real, other) };
    expect(typecheck([old, compare]), real).toMatch(/^compare\.md\.2\.ts\(5,14\): error TS2322/);
  }
});

test('a sample with an error is found, with its place in the document', () => {
  const text = "Text\n\n```ts\nimport { volume } from '@candlespan/indicators/volume'\nvolume({ hight: 1 })\n```\n";
  expect(typecheck([{ path: 'docs/bad.md', text }])).toMatch(/^docs\/bad\.md\.4\.ts\(5,10\): error TS2561/);
});

/** With the same upper and lower case, as GitHub wants it and as macOS does not. */
function exists(path: string): boolean {
  try {
    return realpathSync.native(root + path).endsWith(`/${path}`);
  } catch {
    return false;
  }
}

test('no link points nowhere, and the README leads to every page of docs/', () => {
  expect(deadLinks(documents, exists)).toEqual([]);
  const readme = documents.find(({ path }) => path === 'README.md')!.text;
  // The public tree has whole addresses of its own files there, because npm shows the README without them.
  const pictures = [
    ...readme.matchAll(/(?:src|srcset)="(?:https:\/\/raw\.githubusercontent\.com\/(?:[^/"]+\/){3})?([^"]+\.png)"/g),
  ].map(([, path]) => path!);
  expect(pictures.length).toBeGreaterThan(0);
  expect(pictures.filter((path) => !exists(path))).toEqual([]);
  const pages = documents.map(({ path }) => path).filter((path) => path.startsWith('docs/'));
  expect(pages).toContain('docs/modules.md');
  expect(pages.filter((path) => !readme.includes(`](${path}`))).toEqual([]);
});

test('a dead link is found', () => {
  const page = (path: string, text: string) => ({ path, text });
  const good =
    '# A `b.c`: d-e?\n## Same\n## Same\n[a](#a-bc-d-e) [b](#same-1) [c](docs/other.md#there) [d](package.json) `[e](no)`';
  const bad = '[a](#nowhere) [b](docs/other.md#here) [c](docs/none.md) [d](package.json#x)\n```md\n# Nowhere\n```\n';
  const other = page('docs/other.md', '# There\n[back](../README.md#same) [out](../../README.md)');
  expect(deadLinks([page('README.md', good), other], exists)).toEqual(['docs/other.md: ../../README.md']);
  expect(deadLinks([page('README.md', bad)], exists)).toEqual([
    'README.md: #nowhere',
    'README.md: docs/other.md#here',
    'README.md: docs/none.md',
    'README.md: package.json#x',
  ]);
  const odd = '[a](Package.json) [b](package.json "title") [c][d] [e][]\n\n[d]: package.json';
  expect(deadLinks([page('README.md', odd)], exists)).toEqual([
    'README.md: Package.json',
    'README.md: package.json "title"',
    'README.md: ][d]',
    'README.md: ][]',
    'README.md: [d]: package.json',
  ]);
});

test('the documents know how many indicators there are', () => {
  // `correlation` is a function, so it is not in the list.
  const all = String(builtIn.length + 1);
  const said = ['README.md', 'CHANGELOG.md', 'packages/indicators/README.md'].map((page) => {
    const { text } = documents.find(({ path }) => path === page)!;
    return [page, ...[...text.matchAll(/\b(\d+)(?= indicators\b| of them, such as SMA)/g)].map(([count]) => count)];
  });
  expect(said).toEqual(said.map(([page]) => [page, all]));
});

const samplesIn = (page: string) => samplesOf(documents.find(({ path }) => path === page)!);

test('the first example of the README and of each framework is a whole file, and the step to real prices comes next', () => {
  const firstOf = (page: string, wanted: string) =>
    samplesIn(page)
      .filter(({ language }) => language === wanted)
      .slice(0, 2)
      .map(({ code }) => code);
  const plain = firstOf('README.md', 'ts');
  const both = (name: string, language: string) => {
    const code = firstOf(`docs/${name}.md`, language);
    expect(firstOf(`packages/${name}/README.md`, language)).toEqual(code);
    return code;
  };
  const [react, vue, svelte, angular] = [
    both('react', 'tsx'),
    both('vue', 'vue'),
    both('svelte', 'svelte'),
    both('angular', 'ts'),
  ];
  // The same made-up prices.
  const [prices] = /\/\/ Made-up prices.*?^};?\n(?=\ncreateChart)/ms.exec(plain[0]!)!;
  for (const code of [react[0], vue[0], svelte[0]!.replace(/^  /gm, ''), angular[0]]) {
    expect(code).toContain(prices);
  }
  for (const code of [plain[1], vue[1], svelte[1], angular[1]]) {
    expect(code).toContain("from './datafeed'");
  }
  for (const code of react) {
    expect(code).toContain('export default function App()');
  }
  for (const code of angular) {
    expect(code).toContain('export class App {');
  }
});

test('no sample in the README of a package leaves a name to the reader', () => {
  const open = documents
    .filter(({ path }) => path.startsWith('packages/'))
    .flatMap(samplesOf)
    .filter(({ code }) => /^declare /m.test(code));
  expect(open.map(({ path }) => path)).toEqual([]);
});

const guide = () => documents.find(({ path }) => path === 'docs/modules.md')!;

test('the guide shows the example module as it is', () => {
  const code = samplesOf(guide()).map((sample) => sample.code);
  expect(code).toContain(readFileSync(`${root}examples/modules/high-low.ts`, 'utf8'));
});

test('the package.json in the guide follows the convention for modules', () => {
  const [sample] = samplesOf(guide()).filter(({ language, code }) => language === 'json' && code.includes('"name"'));
  expect(JSON.parse(sample!.code)).toMatchObject({
    name: expect.stringMatching(/^candlespan-module-/),
    keywords: expect.arrayContaining(['candlespan-module']),
    type: 'module',
    exports: { '.': { types: expect.stringMatching(/\.d\.ts$/), default: expect.stringMatching(/\.js$/) } },
    sideEffects: false,
    peerDependencies: { '@candlespan/core': expect.any(String) },
  });
});
