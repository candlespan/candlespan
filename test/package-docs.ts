// Usage: node test/package-docs.ts, after `npm run build`. What somebody has who follows a document: it installs the packages of
// Candlespan that the `npm install` lines above a sample name, and no other, copies what the `cp` lines say, and compiles the sample in `src`.
// test/unit/docs.test.ts compiles all samples too, but there every package is at hand. Needs no network.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { packages, peersOf } from '../build/packages.ts';
import { copiesOf, documents, samplesOf, type Document } from './helpers/documents.ts';
import { linkPackages } from './helpers/app-with-packages.ts';
import { packed } from './helpers/packed.ts';
import { templateCompilers } from './helpers/template-compilers.ts';

const run = promisify(execFile);
const folder = realpathSync(mkdtempSync(join(tmpdir(), 'candlespan-docs-')));
const tarballs = new Map(packed(folder).map(({ name, tarball }) => [name, tarball]));

const OPTIONS = {
  target: 'es2022',
  lib: ['es2022', 'dom', 'dom.iterable'],
  types: [],
  jsx: 'react-jsx',
  strict: true,
  noEmit: true,
  module: 'esnext',
  moduleResolution: 'bundler',
  moduleDetection: 'force',
  verbatimModuleSyntax: true,
};

/** The samples of a document below its first install line, by the packages that stand in all such lines above them. */
function stepsOf(document: Document): Map<string, { file: string; code: string }[]> {
  const lines = [...document.text.matchAll(/npm install((?: @?[\w@/.-]+)+)/g)]
    .filter(([, names]) => names!.includes('@candlespan/'))
    .map(({ 1: names, index }) => ({
      names: names!.trim().split(' '),
      line: document.text.slice(0, index).split('\n').length,
    }));
  const steps = new Map<string, { file: string; code: string }[]>();
  for (const { line, language, code } of samplesOf(document)) {
    const above = lines.filter((each) => each.line < line).flatMap(({ names }) => names);
    if (!above.length || !/^(tsx?|vue|svelte)$/.test(language)) {
      continue;
    }
    const key = [...new Set(above)].sort().join(' ');
    // Another sample can import one that begins with its name.
    const name = /^<!-- (\w+\.(?:vue|svelte)) -->/.exec(code)?.[1];
    // An error names the place in the document.
    steps.set(key, [
      ...(steps.get(key) ?? []),
      { file: name ?? `${basename(document.path)}.${line}.${language}`, code: '\n'.repeat(line - 1) + code },
    ]);
  }
  return steps;
}

const compilers = templateCompilers();

/** What npm or the compiler says against it, or nothing. */
async function errorOf(
  document: Document,
  names: string,
  samples: { file: string; code: string }[],
  place: string,
): Promise<string> {
  const app = join(folder, place);
  mkdirSync(join(app, 'src'), { recursive: true });
  writeFileSync(join(app, 'package.json'), '{ "private": true, "type": "module" }');
  const ours = names
    .split(' ')
    .filter((name) => name.startsWith('@candlespan/'))
    .map((name) => {
      return tarballs.get(name) ?? assert.fail(`${place} installs ${name}, which is no package`);
    });
  const brought = names.split(' ').filter((name) => !name.startsWith('@candlespan/'));
  const peers = packages.filter(({ name }) => names.split(' ').includes(name)).flatMap(peersOf);
  try {
    // An app with a framework has it already, and without the network npm cannot fetch it.
    await run(
      'npm',
      [
        'install',
        '--offline',
        '--no-audit',
        '--no-fund',
        '--loglevel=error',
        ...(peers.length ? ['--legacy-peer-deps'] : []),
        ...ours,
      ],
      { cwd: app },
    );
    linkPackages(app, [...brought, ...peers, ...(peers.length ? ['@types'] : [])]);
    for (const { from, to } of copiesOf(document)) {
      cpSync(join(app, 'node_modules/@candlespan/core', from), join(app, 'src', to), { recursive: true });
    }
    for (const { file, code } of samples) {
      writeFileSync(join(app, 'src', file), code);
    }
    writeFileSync(join(app, 'src/css.d.ts'), "declare module '*.css'\n"); // as Vite and Next.js have it
    const isAngular = names.includes('@candlespan/angular');
    const settings = isAngular
      ? {
          compilerOptions: { ...OPTIONS, experimentalDecorators: true, skipLibCheck: true },
          angularCompilerOptions: { strictTemplates: true },
        }
      : { compilerOptions: OPTIONS };
    writeFileSync(join(app, 'tsconfig.json'), JSON.stringify({ ...settings, include: ['src'] }));
    const has = (ending: string) => samples.some(({ file }) => file.endsWith(ending));
    const kind = has('.svelte') ? 'svelte' : has('.vue') ? 'vue' : isAngular ? 'angular' : undefined;
    await run(
      process.execPath,
      kind ? compilers[kind]('./tsconfig.json') : [resolve('node_modules/typescript/bin/tsc'), '-p', '.'],
      { cwd: app },
    );
    return '';
  } catch (error) {
    const { stdout, stderr } = error as { stdout?: string; stderr?: string };
    return `${stdout ?? ''}${stderr ?? ''}` || String(error);
  }
}

try {
  // A line that forgets a package is found.
  const forgets = {
    path: 'forgets.md',
    text: "npm install @candlespan/core\n\n```ts\nimport { sma } from '@candlespan/indicators'\nexport const id = sma.id\n```\n",
  };
  const todo = [forgets, ...documents].flatMap((document) =>
    [...stepsOf(document)].map(([names, samples], i) => ({
      document,
      names,
      samples,
      place: `${document.path.replaceAll('/', '-')}-${i}`,
    })),
  );
  assert.ok(
    todo.length > documents.filter(({ path }) => path.startsWith('packages/')).length,
    'the install lines are written in another way',
  );
  const wrong: string[] = [];
  const work = async () => {
    for (let next = todo.shift(); next; next = todo.shift()) {
      const { document, names, samples, place } = next;
      const said = await errorOf(document, names, samples, place);
      if (document === forgets) {
        assert.match(said, /^src\/forgets\.md\.4\.ts\(4,21\): error TS2307/);
      } else if (said) {
        wrong.push(`${document.path}, with ${names}\n${said}`);
      } else {
        console.log(`ok ${document.path}: ${samples.length} samples with ${names}`);
      }
    }
  };
  await Promise.all(Array.from({ length: 4 }, work));
  assert.equal(wrong.join('\n'), '');
} finally {
  rmSync(folder, { recursive: true });
}
